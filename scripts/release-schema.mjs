// Release preflight. Compare structural metadata only. Never apply DDL to a target database.
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

const query = `
WITH managed AS (
 SELECT c.oid, c.relname::text AS name
 FROM pg_catalog.pg_class c
 WHERE c.relnamespace='public'::regnamespace
   AND c.relkind IN ('r','p')
   AND NOT EXISTS (
     SELECT 1 FROM pg_catalog.pg_depend d WHERE d.objid=c.oid
       AND d.classid='pg_class'::regclass AND d.deptype='e'
   )
)
SELECT 'table' as kind, name, 'exists' as field, '' AS signature FROM managed
UNION ALL
SELECT 'column', t.name, a.attname,
       concat_ws(' ',format_type(a.atttypid,a.atttypmod),
          CASE WHEN a.attnotnull THEN 'not null' END, pg_get_expr(d.adbin,d.adrelid))
 FROM managed t JOIN pg_attribute a ON a.attrelid=t.oid
 LEFT JOIN pg_attrdef d ON d.adrelid=t.oid AND d.adnum=a.attnum
 WHERE a.attnum>0 AND NOT a.attisdropped
UNION ALL
SELECT 'constraint', t.name, c.conname, pg_get_constraintdef(c.oid)
 FROM managed t JOIN pg_constraint c ON c.conrelid=t.oid
 WHERE c.contype IN ('f','p','u','c','x')
UNION ALL
SELECT 'index', t.name, i.relname, pg_get_indexdef(ix.indexrelid)
 FROM managed t JOIN pg_index ix ON ix.indrelid=t.oid JOIN pg_class i ON i.oid=ix.indexrelid
 WHERE ix.indisvalid AND ix.indisready
UNION ALL
SELECT 'enum', typname, enumlabel, (row_number() over (partition by t.oid order by e.enumsortorder))::text
 FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid
 WHERE typnamespace='public'::regnamespace
`

export async function inspectSchema(connectionString) {
  const { default: pg } = await import('pg')
  const db = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 10000,
    statement_timeout: 20000,
  })
  try {
    await db.connect()
    await db.query('BEGIN READ ONLY')
    await db.query('SET LOCAL search_path=pg_catalog,public')
    const { rows } = await db.query(query)
    await db.query('ROLLBACK')
    const map = Object.create(null)
    for (const { kind, name, field, signature } of rows) {
      const key = (kind === 'enum' ? 'enum.' : 'table.') + name
      ;(map[key] ??= []).push([kind, field, signature])
    }
    const result = {}
    for (const key of Object.keys(map).sort()) {
      result[key] = createHash('sha256')
        .update(JSON.stringify(map[key].map((row) => JSON.stringify(row)).sort()))
        .digest('hex')
    }
    return result
  } finally {
    await db.end()
  }
}

export function requireSchema(expected, current) {
  if (!expected['table.users'] || !expected['table.media'] || !expected['table.rescue_centers'])
    throw Error('Missing schema reference')
  const changed = Object.keys(expected).filter((key) => expected[key] !== current[key])
  if (changed.length) throw Error('Apply reviewed migrations before release')
}

if (import.meta.main) {
  const url = URL.parse(process.env.DATABASE_URI ?? '')
  if (
    process.argv[2] !== '--write-reference' ||
    !process.argv[3] ||
    !url ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    !/^\/sealife(?:_[a-z0-9]+)?_test$/.test(url.pathname)
  )
    throw Error('Schema reference requires the disposable build database')
  try {
    const snapshot = await inspectSchema(url.href)
    requireSchema(snapshot, snapshot)
    await writeFile(process.argv[3], JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' })
    console.log('Checked build schema objects', Object.keys(snapshot).length)
  } catch {
    console.error('Could not generate the reference schema. Check the disposable build database.')
    process.exitCode = 1
  }
}

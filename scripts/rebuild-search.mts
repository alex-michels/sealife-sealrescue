import { getPayload } from 'payload'
import config from '../src/payload.config'
import { indexRequest } from '../src/search/client'
import { rebuild } from '../src/search/rebuild'

async function run() {
  if (
    process.argv.length !== 3 ||
    process.argv[2] !== '--apply' ||
    !process.env.DATABASE_URI ||
    process.env.SEARCH_QUERY_KEY
  ) {
    console.error('Use the separate indexer environment and pass --apply.')
    process.exitCode = 2
    return
  }
  const request = indexRequest()
  const payload = await getPayload({ config })
  try {
    console.log('Searchable records by public index', await rebuild(payload, request))
  } finally {
    await payload.db.destroy?.()
  }
}
run().catch(() => {
  console.error(
    'Search update incomplete. Verify service access, task states and temporary indexes before retrying.',
  )
  process.exitCode = 1
})

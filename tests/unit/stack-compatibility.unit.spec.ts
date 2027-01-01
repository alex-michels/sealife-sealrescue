import { readFileSync } from 'node:fs'
import { buildSchema, graphql } from 'graphql'
import { expect, it } from 'vitest'

const read = (path: string) => readFileSync(path, 'utf8')
const { dependencies, devDependencies, overrides } = JSON.parse(read('package.json')) as {
  dependencies: Record<string, string>
  devDependencies: Record<string, string>
  overrides: { 'monaco-editor': { dompurify: string } }
}
const direct = { ...dependencies, ...devDependencies }
const lock = JSON.parse(read('package-lock.json')).packages as Record<
  string,
  {
    version: string
    dependencies?: Record<string, string>
  }
>
const workflow = read('.github/workflows/test.yml')

it('SEC-11 · CMS packages, database adapter, framework and runner stay aligned', () => {
  for (const [name, version] of Object.entries(direct)) {
    if (name.startsWith('@payloadcms/')) expect(version, name).toBe(direct.payload)
  }
  for (const [first, second] of [
    ['react', 'react-dom'],
    ['next', 'eslint-config-next'],
    ['vitest', '@vitest/coverage-v8'],
    ['playwright', '@playwright/test'],
    ['tailwindcss', '@tailwindcss/postcss'],
  ]) {
    expect(direct[first], first).toBe(direct[second])
  }
  for (const name of ['pg', '@types/pg']) {
    const adapter = lock['node_modules/@payloadcms/db-postgres'].dependencies
    expect(direct[name], name).toBe(adapter?.[name])
    expect(Object.keys(lock).filter((key) => key.endsWith('/node_modules/' + name))).toEqual([])
  }
  expect(lock['node_modules/dompurify'].version).toBe(overrides['monaco-editor'].dompurify)
  expect(read('scripts/visual-test.mjs')).toContain(
    'playwright:v' + direct.playwright + '-noble@sha256:',
  )
})

it('SEC-11 · CI, local runtime, container and provisioning agree on the Node line', () => {
  const major = read('.nvmrc').trim()
  expect(direct['@types/node'].split('.')[0]).toBe(major)
  expect(read('Dockerfile')).toContain('FROM node:' + major + '-alpine')
  expect(read('infra/ansible/group_vars/all.yml')).toContain('node_major: ' + major)
  expect(workflow).toContain('node-version-file: .nvmrc')
})

it('SEC-11 · verify restoration against exactly the PostGIS and restic images pulled by CI', () => {
  const pg = read('deploy/postgres_backup.py').match(
    /POSTGIS = "postgis\/postgis:([^@"]+)@(sha256:[a-f0-9]{64})"/,
  )
  const backup = read('tests/backup/restore_test.py').match(
    /RESTIC = "restic\/restic:[^@"]+@(sha256:[a-f0-9]{64})"/,
  )
  if (!pg || !backup) throw Error('Missing image digest')
  expect(workflow).toContain('docker pull postgis/postgis@' + pg[2])
  expect(workflow).toContain('docker pull restic/restic@' + backup[1])
  for (const source of [workflow, read('docker-compose.yml')]) {
    expect(source).toContain('image: postgis/postgis:' + pg[1])
  }
})

it('SEC-11 · GraphQL resolves variables and rejects unknown fields', async () => {
  const schema = buildSchema('type Query { message(locale: String!): String! }')
  const rootValue = {
    message: ({ locale }: { locale: string }) => (locale === 'ru' ? 'Тюлень' : 'Seal'),
  }
  const source = 'query Example($lang: String!) { message(locale:$lang) }'
  const result = await graphql({ schema, source, rootValue, variableValues: { lang: 'ru' } })
  expect(result.errors).toBeUndefined()
  expect(result.data).toEqual({ message: 'Тюлень' })
  expect((await graphql({ schema, source: '{ missing }' })).errors?.length).toBeGreaterThan(0)
})

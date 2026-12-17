import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { entrySchema, fingerprint, packProposal, citations } from '../src/agents/editorialPack.js'

const files = readdirSync('docs/editorial/drafts')
  .filter((f) => f.endsWith('.json'))
  .sort()
const articles = files.map((file) => {
  const entry = entrySchema.parse(JSON.parse(readFileSync('docs/editorial/drafts/' + file, 'utf8')))
  if (!('paragraphs' in entry) || file !== entry.slug + '.json')
    throw Error('Invalid article file: ' + file)
  return entry
})
const centers = entrySchema
  .array()
  .parse(JSON.parse(readFileSync('docs/rescue-centers/candidates.json', 'utf8')))
if (centers.some((entry) => !('name' in entry)))
  throw Error('Only centers may appear in the directory pack')
const quizzes = readdirSync('docs/editorial/quizzes')
  .filter((file) => file.endsWith('.json'))
  .sort()
  .map((file) => {
    const entry = entrySchema.parse(
      JSON.parse(readFileSync('docs/editorial/quizzes/' + file, 'utf8')),
    )
    if (!('questions' in entry) || file !== entry.slug + '.json')
      throw Error('Invalid quiz file: ' + file)
    return entry
  })
const entries = [...articles, ...centers, ...quizzes]
const manifest = Object.fromEntries(entries.map((entry) => [entry.slug, fingerprint(entry)]))
if (
  !centers.length ||
  !articles.length ||
  !quizzes.length ||
  Object.keys(manifest).length !== entries.length
)
  throw Error('Empty pack or duplicate slug')
const path = 'src/agents/editorialManifest.json'
const serialized = JSON.stringify(manifest, null, 2) + '\n'
const mode = process.argv[2]
if (mode === '--manifest') {
  writeFileSync(path, serialized)
} else {
  if (readFileSync(path, 'utf8').replaceAll('\r\n', '\n') !== serialized)
    throw Error('Manifest differs. Review the changes before refreshing it.')
  for (const entry of entries)
    packProposal(
      entry,
      citations(entry).map((_, i) => i + 1),
    )
  if (mode === '--queue') {
    const { queuePack } = await import('../src/agents/queuePack.js')
    const { AgentCMSClient } = await import('../src/agents/cmsClient.js')
    const { AGENT_CMS_URL, EDITORIAL_AGENT_API_KEY } = process.env
    if (!AGENT_CMS_URL || !EDITORIAL_AGENT_API_KEY)
      throw Error('Explicit CMS URL and dedicated editorial agent key required')
    const result = await queuePack(
      new AgentCMSClient(AGENT_CMS_URL, EDITORIAL_AGENT_API_KEY),
      entries,
    )
    console.log(result)
  } else if (mode) throw Error('Unsupported option')
}
console.log(
  `Checked ${articles.length} articles, ${centers.length} centers and ${quizzes.length} quizzes. No publication actions.`,
)

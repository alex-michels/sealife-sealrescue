import { legalReadiness } from '../src/site/legalReadiness'
const { problems, revision } = legalReadiness()
if (!revision) {
  console.error('Legal review pending')
  for (const field of problems) console.error('- ' + field)
  process.exitCode = 1
} else
  console.log(
    'Structural checks passed. Legal and operator review still required.\nRevision ' + revision,
  )

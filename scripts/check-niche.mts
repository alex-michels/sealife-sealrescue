import { readFile } from 'node:fs/promises'
import { nicheSchema } from '../src/site/nicheSchema'
import { gamesSeed } from '../src/seed/m1SeedData'

try {
  if (process.argv.length > 3) throw Error()
  const data: unknown = JSON.parse(await readFile(process.argv[2] ?? 'src/site/niche.json', 'utf8'))
  const profile = nicheSchema.safeParse(data)
  if (!profile.success) {
    for (const issue of profile.error.issues)
      console.error(
        'Invalid profile at ' + (issue.path.join('.') || 'root') + ' (' + issue.code + ')',
      )
    process.exitCode = 1
  } else if (profile.data.games.some((slug) => !gamesSeed.some((game) => game.slug === slug))) {
    console.error('Unknown baseline game. Review the seed and iframe policy before enabling it.')
    process.exitCode = 1
  } else {
    console.log(
      'Valid profile ' +
        profile.data.id +
        ' · ' +
        Object.keys(profile.data.sections).length +
        ' sections · ' +
        profile.data.games.length +
        ' baseline games',
    )
  }
} catch {
  console.error('Expected one readable local JSON profile. See docs/niche.md.')
  process.exitCode = 1
}

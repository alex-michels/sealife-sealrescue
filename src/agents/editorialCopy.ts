type EditorialInput = {
  name: string
  action: string
  eventDate: string
  sourceUrl: string
  official: boolean
  slug: string
}

// Only the verb changes in the headline. Keep the count, qualifiers and destination verbatim.
const headlines = new Map([
  ['rescued', 'rescues'],
  ['admitted', 'admits'],
  ['treated', 'treats'],
  ['rehabilitated', 'rehabilitates'],
  ['released', 'releases'],
  ['transferred', 'transfers'],
  ['returned', 'returns'],
  ['took in', 'takes in'],
  ['opened', 'opens'],
  ['reopened', 'reopens'],
  ['closed', 'closes'],
])

/** M3-T01. One checked event from checkLead, with no inference about outcomes or current status. */
export function editorialCopy(input: EditorialInput) {
  const { name, action, eventDate, sourceUrl, official, slug } = input
  const verb = action.startsWith('took in ') ? 'took in' : action.split(' ')[0]
  const headline = headlines.get(verb)
  if (!headline) throw new Error('unsupported_news_action')
  const title = `${name} ${headline}${action.slice(verb.length)}`
  const day = new Date(eventDate).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const outlet = new URL(sourceUrl).hostname.replace(/^www\./, '')
  const attribution = official ? 'From the centre’s own account' : `Reported by ${outlet}`
  const report = official
    ? `${name} says it ${action} on ${day}.`
    : `According to ${outlet}, ${name} ${action} on ${day}.`
  const canonical = `https://sealife.info/en/${slug}`

  return {
    title,
    excerpt: `${day} · ${attribution}`,
    paragraphs: [report],
    vk: `${title}\n\n${day} · ${attribution}\n\nRead the story on SeaLife.Info\n${canonical}`,
    telegram: `${report}\n\n${canonical}`,
    related: { label: 'More rescue news', url: 'https://sealife.info/en/news?topic=rescue' },
  }
}

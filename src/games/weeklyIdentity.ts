import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// A local test without Payload still needs consistent signatures for this process.
const temporaryKey = randomBytes(32)

export function gameSigningKey() {
  const secret = process.env.PAYLOAD_SECRET
  if (secret) return secret
  if (process.env.NODE_ENV === 'production') throw new Error('PAYLOAD_SECRET is required')
  return temporaryKey
}

function mac(value: string, game: string, season: string) {
  // Bind Hunter to its week even if a stale cookie arrives after the Monday reset.
  // Existing Seal Run cookies retain their signature and rolling seven-day lifetime.
  const scope = game === 'seal-run' ? game : `${game}:${season}`
  return createHmac('sha256', gameSigningKey()).update(`${scope}-player:${value}`).digest('hex')
}

/** A functional game cookie is issued only after the player chooses a ranked round. */
export function weeklyIdentity(
  headers: Headers,
  season: string,
  game: 'seal-run' | 'seal-the-hunter',
  ttl = 0,
) {
  const name = game === 'seal-run' ? 'seal_run_player' : 'seal_hunt_player'
  const value = headers
    .get('cookie')
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${name}=`))
    ?.slice(name.length + 1)
  let id: string | undefined
  if (value && /^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(value)) {
    const [candidate, signature] = value.split('.')
    if (timingSafeEqual(Buffer.from(signature), Buffer.from(mac(candidate, game, season))))
      id = candidate
  }
  let cookie: string | undefined
  if (!id && ttl > 0) {
    id = randomBytes(16).toString('hex')
    cookie = `${name}=${id}.${mac(id, game, season)}; Path=/api/leaderboard; Max-Age=${ttl}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
  }
  if (!id) return null
  const seed = createHash('sha256').update(`${id}:${season}`).digest().readUInt32BE(0)
  return { seed, cookie }
}

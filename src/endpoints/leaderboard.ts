import type { Endpoint, PayloadRequest, Where } from 'payload'
import type { GameScore } from '@/payload-types'
import { z } from 'zod'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto'
import { RULES_VERSION, runIdentity, runRoundsSchema, validateRun } from '../games/sealRun'
import { gameSigningKey, weeklyIdentity } from '../games/weeklyIdentity'

/**
 * Server-authoritative лидерборд (SH-06/07). Публичный клиент НЕ пишет в БД напрямую —
 * только через эти endpoints: валидация (Zod), анти-чит (плаузибилити-капы),
 * ограничение частоты по краткоживущим счётчикам без записи IP.
 *
 * Имя игрока локализуемо и варьируется по шаблонам (Adj/Mod/Pref-/-Suf + Noun), что
 * расширяет пространство имён до ~40k без чисел. Идентичность собирается из (seed, game)
 * детерминированным PRNG → набор частей (locale-независимо). В БД храним canonical EN-рендер
 * (alias, ключ дедупа) + части (nameParts, для локализации на клиенте). Свободного текста нет
 * (нет UGC). Дедуп: одна строка на (game, playerKey, season), храним МАКСИМУМ счёта.
 *
 * Доска ЕДИНАЯ — деление desktop/mobile снято (решение 2026-07-03): Seal Run играет в
 * фиксированном логическом поле («равный горизонт»), и для консистентности между играми
 * Seal Hunter тоже идёт одной доской — остаточный портрет-vs-ландшафт спред (~единицы %)
 * принят осознанно; см. docs/game-seal-hunter.md § Fairness.
 *
 *  POST /api/leaderboard   — отправить результат (upsert max), вернуть ранг + первую страницу
 *  GET  /api/leaderboard   — прочитать доску (?game=&page=&limit=)
 */

// ⚠️ KEEP IN SYNC (порядок/длина списков, PATTERNS, mulberry32, порядок бросков) с
// public/games/seal-hunt-v1/core/alias.js — иначе имя на старте разойдётся с доской.
const ADJ_EN = [
  'Salty',
  'Brave',
  'Sleepy',
  'Cosy',
  'Misty',
  'Sunny',
  'Plump',
  'Swift',
  'Gentle',
  'Jolly',
  'Bold',
  'Lucky',
  'Mellow',
  'Nimble',
  'Quiet',
  'Shiny',
  'Snug',
  'Tidal',
  'Wavy',
  'Zippy',
  'Pebbly',
  'Breezy',
  'Frosty',
  'Glossy',
  'Hardy',
  'Merry',
  'Splashy',
  'Whiskered',
  'Mighty',
  'Deep',
  'Ancient',
  'Pearly',
  'Amber',
  'Spotted',
  'Prickly',
  'Slippery',
  'Foamy',
  'Grumpy',
  'Royal',
  'Curious',
]
const MOD_EN = [
  'Chonky',
  'Fluffy',
  'Round',
  'Smol',
  'Beeg',
  'Derpy',
  'Sandy',
  'Pudgy',
  'Floofy',
  'Squishy',
  'Blubbery',
  'Cuddly',
]
const NOUN_EN = [
  'Seal',
  'Walrus',
  'Whale',
  'Dolphin',
  'Narwhal',
  'Spermwhale',
  'Crab',
  'Octopus',
  'Squid',
  'Lobster',
  'Anchovy',
  'Salmon',
  'Burbot',
  'Perch',
  'Eel',
  'Ray',
  'Seahorse',
  'Krill',
  'Coral',
  'Kraken',
  'Triton',
  'Merman',
  'Catfish',
  'Bubble',
  'Buoy',
  'Anchor',
  'Reef',
  'Beacon',
  'Cormorant',
  'Puffin',
  'Penguin',
  'Sturgeon',
  'Halibut',
  'Marlin',
  'Sprat',
  'Pollock',
  'Tuna',
  'Crayfish',
  'Urchin',
  'Mollusk',
  'Scallop',
  'Leviathan',
  'Serpent',
  'Pelican',
  // — милые/умилительные (M-DE-NAMES); локализация рода/слов — на клиенте (alias.js), здесь канонический EN.
  'Sealie',
  'Chonker',
  'Toughie',
  'Nixie',
  'Gobbler',
  'Zucchini',
  'Sea Cucumber',
  'Spud',
  'Submarine',
  'Donut',
  'Dumplet',
]
const PREFIX_EN = ['Seal', 'Pup', 'Selkie', 'Walrus']
const SUFFIX_EN = ['Bun', 'Loaf', 'Blob', 'Bean', 'Pud']

// Шаблоны имени: какие части участвуют (noun есть всегда).
const PATTERNS: Array<{ adj?: boolean; mod?: boolean; pref?: boolean; suf?: boolean }> = [
  {},
  { adj: true },
  { mod: true },
  { adj: true, mod: true },
  { pref: true },
  { adj: true, pref: true },
  { suf: true },
  { adj: true, suf: true },
]

type NameParts = { adj?: number; mod?: number; noun: number; pref?: number; suf?: number }

function hashStr(s: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}
function mulberry32(a: number): () => number {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Детерминированные части имени из (seed, game). Соль по игре → разные имена в разных играх. */
export function makeParts(seed: number, game: string): NameParts {
  const rnd = mulberry32(((seed >>> 0) ^ hashStr(game)) >>> 0)
  const patIdx = Math.floor(rnd() * PATTERNS.length)
  const adj = Math.floor(rnd() * ADJ_EN.length)
  const mod = Math.floor(rnd() * MOD_EN.length)
  const noun = Math.floor(rnd() * NOUN_EN.length)
  const pref = Math.floor(rnd() * PREFIX_EN.length)
  const suf = Math.floor(rnd() * SUFFIX_EN.length)
  const pat = PATTERNS[patIdx]
  const parts: NameParts = { noun }
  if (pat.adj) parts.adj = adj
  if (pat.mod) parts.mod = mod
  if (pat.pref) parts.pref = pref
  if (pat.suf) parts.suf = suf
  return parts
}

/** Недельный односторонний ключ игрока. Сырой seed НЕ хранится; хэш ротируется по season. */
function playerKeyFor(seed: number, game: string, season: string): string {
  return createHash('sha256').update(`${seed}:${game}:${season}`).digest('hex').slice(0, 24)
}

/** Канонический EN base-рендер (без суффикса). */
export function renderEn(p: NameParts): string {
  const out: string[] = []
  if (p.adj != null) out.push(ADJ_EN[p.adj])
  if (p.mod != null) out.push(MOD_EN[p.mod])
  let n = NOUN_EN[p.noun]
  if (p.pref != null) n = `${PREFIX_EN[p.pref]} ${n}`
  if (p.suf != null) n = `${n} ${SUFFIX_EN[p.suf]}`
  out.push(n)
  return out.join(' ')
}

/** ISO-неделя (YYYY-Www) — сезон доски, сбрасывается еженедельно. Экспорт — для QA-17. */
export function currentSeason(d = new Date()): string {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dayNum = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - dayNum + 3)
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4))
  const week =
    1 +
    Math.round(
      ((date.getTime() - firstThursday.getTime()) / 86400000 -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    )
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** Конец сезона = старт следующей ISO-недели (ближайший понедельник 00:00 UTC). Экспорт — для QA-17. */
export function seasonEnd(d = new Date()): Date {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dow = (date.getUTCDay() + 6) % 7 // 0=Пн … 6=Вс
  date.setUTCDate(date.getUTCDate() + (7 - dow)) // следующий понедельник
  return date // 00:00 UTC
}

// — Ленивая еженедельная очистка: удаляем прошлые сезоны (не чаще раза в час на процесс).
// Анонимные данные не нужны после сброса → минимизация + ограничение роста БД.
let lastPrune = 0
async function pruneOldSeasons(req: PayloadRequest): Promise<void> {
  const now = Date.now()
  if (now - lastPrune < 3_600_000) return
  const season = currentSeason(new Date(now))
  // An eligible Sunday round must still rank against the complete previous board.
  // Public reads switch to Monday's season immediately, independently of cleanup.
  if (currentSeason(new Date(now - TOKEN_TTL_MS)) !== season) return
  lastPrune = now
  try {
    await req.payload.delete({
      collection: 'game-scores',
      where: {
        and: [
          { season: { not_equals: season } },
          {
            or: [
              { season: { not_equals: currentSeason(new Date(now - 604_800_000)) } },
              { createdAt: { less_than: new Date(now - 3_600_000).toISOString() } },
            ],
          },
        ],
      },
    })
  } catch {
    /* best-effort */
  }
}

// Store only keyed digests and timestamps in this process. Keep the sliding window across
// minute boundaries, and discard the key when the last active bucket expires.
let bucketKey = randomBytes(32)
const HITS = new Map<string, number[]>()
let lastSweep = 0
function rateLimited(ip: string, limit = 30, windowMs = 60_000): boolean {
  const now = Date.now()
  // Expire inactive visitors too, including those who only started a single round.
  if (now - lastSweep >= windowMs) {
    lastSweep = now
    for (const [key, timestamps] of HITS) {
      if (timestamps[timestamps.length - 1] <= now - windowMs) HITS.delete(key)
    }
  }
  if (!HITS.size) bucketKey = randomBytes(32)
  const bucket = createHmac('sha256', bucketKey).update(ip).digest('hex')
  const arr = (HITS.get(bucket) ?? []).filter((t) => now - t < windowMs)
  arr.push(now)
  HITS.set(bucket, arr)
  return arr.length > limit
}
function clientIp(req: PayloadRequest): string {
  const xff = req.headers.get('x-forwarded-for')
  return (xff ? xff.split(',').at(-1)?.trim() : '') || req.headers.get('x-real-ip') || 'local'
}

// — Play-token (анти-чит, SH-08): подписанный HMAC-токен выдаётся на СТАРТЕ игры; на submit
// проверяется подпись, привязка к game, возраст (нужно реально отыграть ~раунд) и
// одноразовость. Без БД/PII: секрет подписывает stateless-токен, израсходованные nonce —
// в памяти. Это поднимает планку: счёт нельзя залить, не «прожив» ~раунд, и токен — на 1 раз.
const TOKEN_TTL_MS = 1_800_000 // 30 мин — окно валидности токена
// Раунд = 60с. Нижняя граница реально отыгранного времени — с запасом под задержку выдачи
// play-token: токен метит время, когда ОТВЕТИЛ `/start`, а холодный старт роутдендпоинта
// (особенно dev/Turbopack — наблюдали 6.4с, первый компайл бывает 10–20с) съедает margin и
// легитимный 60-секундный раунд получает `token_age`. 40с всё ещё требует существенной игры.
const MIN_PLAY_MS = 40_000
// The client submits simulated play time. Loading time and pauses only affect token age.
const HUNTER_ROUND_MS = 60_000
const catchScoreCap = (durationMs: number) => Math.ceil((durationMs / 1000) * 3) + 8
// В теле токена нет поля board (снято): старые токены с лишним `b` остаются валидными
// на окно деплоя — подпись цела, а лишнее поле просто игнорируется.
type TokenData = {
  g: string
  t: number
  n: string
  s?: string
  cs?: string
  rv?: string
  p?: number
}
function signToken(game: string, extra: Partial<TokenData> = {}, now = Date.now()): string {
  const body = Buffer.from(
    JSON.stringify({ ...extra, g: game, t: now, n: randomBytes(9).toString('hex') }),
  ).toString('base64url')
  const sig = createHmac('sha256', gameSigningKey()).update(body).digest('base64url')
  return `${body}.${sig}`
}
function verifyToken(token: string): TokenData | null {
  const dot = token.indexOf('.')
  if (dot <= 0) return null
  const body = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  const expect = createHmac('sha256', gameSigningKey()).update(body).digest('base64url')
  const a = Buffer.from(sig),
    b = Buffer.from(expect)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const d = JSON.parse(Buffer.from(body, 'base64url').toString()) as TokenData
    if (typeof d.g === 'string' && typeof d.t === 'number' && typeof d.n === 'string') return d
  } catch {
    /* ignore */
  }
  return null
}
const usedNonces = new Map<string, number>()
function consumeNonce(n: string): boolean {
  const now = Date.now()
  if (usedNonces.size > 5000) for (const [k, exp] of usedNonces) if (exp < now) usedNonces.delete(k)
  if (usedNonces.has(n)) return false
  usedNonces.set(n, now + TOKEN_TTL_MS)
  return true
}

// `board` в теле старых клиентов Zod молча отбрасывает (unknown keys strip) — обратная
// совместимость на окно деплоя.
const SubmitBody = z
  .object({
    game: z.string().min(1).max(64),
    score: z.number().int().min(0).max(500_000),
    durationMs: z.number().int().min(0).max(750_050),
    seed: z.number().int().min(0).max(4_294_967_295),
    token: z.string().min(10).max(512),
    rounds: runRoundsSchema.optional(),
  })
  .refine((d) => d.game === 'seal-run' || (d.score <= 100_000 && d.durationMs <= 600_000))

const PAGE_SIZE = 50
const MAX_LIMIT = 100

async function gameIdBySlug(req: PayloadRequest, slug: string): Promise<number | null> {
  const { docs } = await req.payload.find({
    collection: 'games',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
  })
  return docs[0] ? (docs[0].id as number) : null
}

function publicRow(d: Pick<GameScore, 'alias' | 'nameParts' | 'suffix' | 'score'>, rank: number) {
  return {
    rank,
    alias: d.alias,
    parts: d.nameParts as NameParts,
    suffix: d.suffix ?? 0,
    score: d.score,
  }
}

async function page(
  req: PayloadRequest,
  game: number,
  season: string,
  pageNum: number,
  limit: number,
) {
  const where = { game: { equals: game }, season: { equals: season } }
  const res = await req.payload.find({
    collection: 'game-scores',
    where,
    sort: ['-score', 'createdAt', 'id'],
    limit,
    page: pageNum,
    depth: 0,
  })
  const offset = (pageNum - 1) * limit
  const top = res.docs.map((d, i) => ({
    ...publicRow(d, offset + i + 1),
    ...(d.distance != null
      ? {
          distance: d.distance,
          fishCollected: d.fishCollected,
          livesRemaining: d.livesRemaining,
          levelsCompleted: d.levelsCompleted,
        }
      : {}),
  }))
  return {
    rows: res.docs,
    data: { top, total: res.totalDocs, page: pageNum, hasMore: res.hasNextPage },
  }
}

type HunterEntry = Pick<GameScore, 'id' | 'createdAt' | 'playerKey'>

// The same ordinal order decides who is ahead for both rank and rival selection.
// Other games keep competition ranking for tied scores.
function aheadOf(score: number, hunter?: Pick<HunterEntry, 'id' | 'createdAt'>): Where {
  if (!hunter) return { score: { greater_than: score } }
  return {
    or: [
      { score: { greater_than: score } },
      { score: { equals: score }, createdAt: { less_than: hunter.createdAt } },
      {
        score: { equals: score },
        createdAt: { equals: hunter.createdAt },
        id: { less_than: hunter.id },
      },
    ],
  }
}

async function rankFor(
  req: PayloadRequest,
  game: number,
  season: string,
  score: number,
  hunter?: Pick<HunterEntry, 'id' | 'createdAt'>,
) {
  const better = await req.payload.count({
    collection: 'game-scores',
    where: {
      game: { equals: game },
      season: { equals: season },
      ...aheadOf(score, hunter),
    },
  })
  return better.totalDocs + 1
}

function standing(rank: number, total: number) {
  const percentile = total > 0 ? Math.max(1, Math.min(100, Math.round((rank / total) * 100))) : 100
  return { rank, percentile }
}

// SH-17. Target the row just above the player or the bottom of the board for
// newcomers. Only weekly keys are used for exclusion, never display aliases.
async function hunterRival(
  req: PayloadRequest,
  game: number,
  season: string,
  board: Awaited<ReturnType<typeof page>>,
  player?: HunterEntry & { score: number; rank?: number },
) {
  const cap = catchScoreCap(HUNTER_ROUND_MS)
  const { rows, data } = board
  if (!data.total || player?.rank === 1 || (player && player.score >= cap)) return null
  const rank = player ? player.rank && player.rank - 1 : data.total
  const i = data.top.findIndex((row) => row.rank === rank)
  if (i !== -1 && (!player || rows[i].playerKey !== player.playerKey)) {
    return rows[i].score < cap ? publicRow(rows[i], data.top[i].rank) : null
  }

  // Reverse all three sort keys. A tied player behind us cannot be a rival.
  // Limit to one result without a pagination count, regardless of board size.
  const { docs } = await req.payload.find({
    collection: 'game-scores',
    where: {
      game: { equals: game },
      season: { equals: season },
      ...(player
        ? { playerKey: { not_equals: player.playerKey }, ...aheadOf(player.score, player) }
        : {}),
    },
    sort: ['score', '-createdAt', '-id'],
    select: { alias: true, nameParts: true, suffix: true, score: true, createdAt: true },
    limit: 1,
    pagination: false,
    depth: 0,
  })
  const rival = docs[0]
  if (!rival || rival.score >= cap) return null
  const ordinal = rank ?? (await rankFor(req, game, season, rival.score, rival))
  return publicRow(rival, ordinal)
}

export const leaderboardSubmit: Endpoint = {
  path: '/leaderboard',
  method: 'post',
  handler: async (req) => {
    if (rateLimited(clientIp(req))) {
      return Response.json({ error: 'rate_limited' }, { status: 429 })
    }

    let raw: unknown
    try {
      raw = await req.json?.()
    } catch {
      return Response.json({ error: 'bad_json' }, { status: 400 })
    }

    const parsed = SubmitBody.safeParse(raw)
    if (!parsed.success) {
      return Response.json({ error: 'invalid_input' }, { status: 400 })
    }
    const { game: slug, score, durationMs, seed, token } = parsed.data

    // — Play-token: подпись, привязка к game, реально отыгранное время, одноразовость.
    const tok = verifyToken(token)
    if (!tok || tok.g !== slug) {
      return Response.json({ error: 'invalid_token' }, { status: 401 })
    }
    const elapsed = Date.now() - tok.t
    const isRun = slug === 'seal-run'
    if (slug === 'seal-the-hunter' && (tok.p !== seed || !tok.s)) {
      return Response.json({ error: 'invalid_player' }, { status: 401 })
    }
    if (elapsed < (isRun ? 3000 : MIN_PLAY_MS) || elapsed > TOKEN_TTL_MS) {
      return Response.json({ error: 'token_age' }, { status: 422 })
    }
    // Заявленная длительность не может превышать реально прошедшее время + запас на задержку
    // выдачи токена (см. MIN_PLAY_MS). 20с покрывает холодный старт `/start`, не пропуская читы.
    if (durationMs > elapsed + (isRun ? 1000 : 20_000)) {
      return Response.json({ error: 'duration_mismatch' }, { status: 422 })
    }

    // — Анти-чит: длительность раунда фиксирована (~60с) и счёт правдоподобен.
    // catchScoreCap — потолок «пойманных в секунду». Запас над реальным человеком;
    // подстраивать по анонимизированному распределению очков, когда появится трафик (SH-08).
    let runStats: ReturnType<typeof validateRun> = null
    if (isRun) {
      if (!tok.s || tok.cs !== tok.s || tok.rv !== RULES_VERSION || tok.p !== seed) {
        return Response.json({ error: 'invalid_course_token' }, { status: 401 })
      }
      if (
        !parsed.data.rounds ||
        !(runStats = validateRun(parsed.data.rounds, tok.cs, score, durationMs))
      ) {
        return Response.json({ error: 'implausible_run' }, { status: 422 })
      }
    } else {
      const validDuration =
        slug === 'seal-the-hunter'
          ? durationMs === HUNTER_ROUND_MS
          : durationMs >= 50_000 && durationMs <= 70_000
      if (!validDuration) {
        return Response.json({ error: 'implausible_duration' }, { status: 422 })
      }
      if (score > catchScoreCap(durationMs)) {
        return Response.json({ error: 'implausible_score' }, { status: 422 })
      }
    }

    if (!consumeNonce(tok.n)) {
      return Response.json({ error: 'token_used' }, { status: 409 })
    }

    const game = await gameIdBySlug(req, slug)
    if (game == null) {
      return Response.json({ error: 'unknown_game' }, { status: 404 })
    }

    const season = tok.s ?? currentSeason()
    const parts = makeParts(seed, slug)
    const baseAlias = renderEn(parts)
    const playerKey = playerKeyFor(seed, slug, season)

    // — Идентичность игрока за неделю = playerKey. Одна строка на (game, playerKey, season).
    // limit 5 + ленивое слияние: на неделе деплоя «единой доски» у игрока могли остаться
    // ДВЕ строки (бывшие desktop/mobile) — оставляем лучшую, лишние удаляем.
    const mineRes = await req.payload.find({
      collection: 'game-scores',
      where: {
        game: { equals: game },
        playerKey: { equals: playerKey },
        season: { equals: season },
      },
      sort: slug === 'seal-the-hunter' ? ['-score', 'createdAt', 'id'] : ['-score', 'createdAt'],
      limit: 5,
      depth: 0,
    })
    const mine = mineRes.docs[0]
    for (const dup of mineRes.docs.slice(1)) {
      try {
        await req.payload.delete({ collection: 'game-scores', id: dup.id })
      } catch {
        /* best-effort */
      }
    }
    let best = score
    let alias: string
    let suffix: number
    let entry = mine
    if (mine) {
      // тот же игрок: храним максимум счёта.
      best = Math.max(mine.score as number, score)
      // Имя — детерминированная f(seed) от текущих списков. Если списки имён менялись между
      // сабмитами (деплой), сохранённые части устаревают и строка доски расходится с приветствием.
      // Сравниваем по полям (jsonb не хранит порядок ключей) и при расхождении освежаем идентичность.
      const np = (mine.nameParts ?? {}) as NameParts
      const partsChanged =
        np.noun !== parts.noun ||
        np.adj !== parts.adj ||
        np.mod !== parts.mod ||
        np.pref !== parts.pref ||
        np.suf !== parts.suf
      if (partsChanged) {
        // Пересчитываем суффикс уникальности под НОВЫЙ base (исключая себя).
        const sameBase = await req.payload.count({
          collection: 'game-scores',
          where: {
            game: { equals: game },
            baseAlias: { equals: baseAlias },
            season: { equals: season },
            id: { not_equals: mine.id },
          },
        })
        suffix = sameBase.totalDocs >= 1 ? sameBase.totalDocs + 1 : 0
        alias = suffix >= 2 ? `${baseAlias} ${suffix}` : baseAlias
        await req.payload.update({
          collection: 'game-scores',
          id: mine.id,
          data: {
            baseAlias,
            suffix,
            alias,
            nameParts: parts,
            score: best,
            ...(score > (mine.score as number) ? { durationMs, ...runStats } : {}),
          },
        })
      } else {
        alias = mine.alias as string
        suffix = (mine.suffix as number) ?? 0
        if (score > (mine.score as number)) {
          await req.payload.update({
            collection: 'game-scores',
            id: mine.id,
            data: { score, durationMs, ...runStats },
          })
        }
      }
    } else {
      // новый игрок за неделю: уникализируем ИМЯ суффиксом при коллизии base с ДРУГИМ игроком
      const sameBase = await req.payload.count({
        collection: 'game-scores',
        where: {
          game: { equals: game },
          baseAlias: { equals: baseAlias },
          season: { equals: season },
        },
      })
      suffix = sameBase.totalDocs >= 1 ? sameBase.totalDocs + 1 : 0
      alias = suffix >= 2 ? `${baseAlias} ${suffix}` : baseAlias
      entry = await req.payload.create({
        collection: 'game-scores',
        data: {
          game,
          playerKey,
          baseAlias,
          suffix,
          alias,
          nameParts: parts,
          score,
          durationMs,
          season,
          ...runStats,
        },
      })
    }

    // — Ранг по лучшему счёту игрока.
    const rank = await rankFor(
      req,
      game,
      season,
      best,
      slug === 'seal-the-hunter' ? entry : undefined,
    )
    const board = await page(req, game, season, 1, PAGE_SIZE)
    const first = board.data

    void pruneOldSeasons(req)

    return Response.json({
      alias,
      parts,
      suffix,
      season,
      resetAt: seasonEnd(new Date(tok.t)).toISOString(),
      score: best,
      submitted: score,
      improved: !mine || score > (mine.score as number),
      ...(slug === 'seal-the-hunter'
        ? { rival: await hunterRival(req, game, season, board, { ...entry, score: best, rank }) }
        : {}),
      ...standing(rank, first.total),
      total: first.total,
      page: 1,
      hasMore: first.hasMore,
      top: first.top,
    })
  },
}

export const leaderboardRead: Endpoint = {
  path: '/leaderboard',
  method: 'get',
  handler: async (req) => {
    const url = new URL(req.url ?? '')
    const slug = url.searchParams.get('game') ?? ''
    const pageNum = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10) || 1)
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, parseInt(url.searchParams.get('limit') ?? String(PAGE_SIZE), 10) || PAGE_SIZE),
    )
    const now = new Date()
    const season = currentSeason(now)
    const resetAt = seasonEnd(now).toISOString()
    const hunter = slug === 'seal-the-hunter'
    const headers = { 'Cache-Control': 'no-store' }
    const game = slug ? await gameIdBySlug(req, slug) : null
    if (game == null) {
      return Response.json(
        {
          season,
          resetAt,
          total: 0,
          page: pageNum,
          hasMore: false,
          top: [],
          ...(hunter ? { personalBest: null, player: null, rival: null } : {}),
        },
        { headers },
      )
    }
    const board = await page(req, game, season, pageNum, limit)
    const res = board.data
    const identity =
      slug === 'seal-run'
        ? runIdentity(req.headers, season)
        : hunter
          ? weeklyIdentity(req.headers, season, slug)
          : null
    let player = null
    let hunterEntry: GameScore | undefined
    let personalBest = null
    let position: ReturnType<typeof standing> | undefined
    if (identity) {
      const mine = await req.payload.find({
        collection: 'game-scores',
        depth: 0,
        limit: 1,
        where: {
          game: { equals: game },
          season: { equals: season },
          playerKey: { equals: playerKeyFor(identity.seed, slug, season) },
        },
        sort: hunter ? ['-score', 'createdAt', 'id'] : '-score',
      })
      const entry = mine.docs[0]
      personalBest = entry?.score ?? null
      if (hunter && entry) {
        hunterEntry = entry
        player = { alias: entry.alias, parts: entry.nameParts, suffix: entry.suffix }
        // Only page one initializes the board. Extra pages just append rows.
        if (pageNum === 1) {
          const rank = await rankFor(req, game, season, entry.score, entry)
          position = standing(rank, res.total)
        }
      }
    }
    return Response.json(
      {
        season,
        resetAt,
        ...res,
        ...(slug === 'seal-run' || hunter ? { personalBest } : {}),
        ...(hunter
          ? {
              player,
              rival: await hunterRival(
                req,
                game,
                season,
                board,
                hunterEntry && { ...hunterEntry, rank: position?.rank },
              ),
            }
          : {}),
        ...position,
      },
      { headers },
    )
  },
}

/** Выдать play-token на старте раунда (анти-чит, SH-08). ?board= старых клиентов игнорируется. */
export const leaderboardStart: Endpoint = {
  path: '/leaderboard/start',
  method: 'get',
  handler: async (req) => {
    const url = new URL(req.url ?? '')
    const slug = url.searchParams.get('game') ?? ''
    if (!slug) return Response.json({ error: 'bad_request' }, { status: 400 })
    if (slug === 'seal-run') {
      if (rateLimited(clientIp(req), 60))
        return Response.json({ error: 'rate_limited' }, { status: 429 })
      const season = currentSeason()
      const identity = runIdentity(req.headers, season, true)!
      const headers = new Headers({ 'Cache-Control': 'no-store' })
      if (identity.cookie) headers.set('Set-Cookie', identity.cookie)
      return Response.json(
        {
          token: signToken(slug, { s: season, cs: season, rv: RULES_VERSION, p: identity.seed }),
          season,
          courseSeed: season,
          rulesVersion: RULES_VERSION,
          seed: identity.seed,
          parts: makeParts(identity.seed, slug),
        },
        { headers },
      )
    }
    if (slug === 'seal-the-hunter') {
      if (rateLimited('hunter-start:' + clientIp(req), 60))
        return Response.json({ error: 'rate_limited' }, { status: 429 })
      const now = new Date()
      const season = currentSeason(now)
      const ttl = Math.ceil((seasonEnd(now).getTime() - now.getTime()) / 1000)
      const { seed, cookie } = weeklyIdentity(req.headers, season, slug, ttl)!
      const headers = new Headers({ 'Cache-Control': 'no-store' })
      if (cookie) headers.set('Set-Cookie', cookie)
      return Response.json(
        {
          token: signToken(slug, { s: season, p: seed }, now.getTime()),
          season,
          seed,
          parts: makeParts(seed, slug),
        },
        { headers },
      )
    }
    return Response.json({ token: signToken(slug) }, { headers: { 'Cache-Control': 'no-store' } })
  },
}

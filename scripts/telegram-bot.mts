import { Client } from 'pg'
import { z } from 'zod'
import { legalReadiness } from '../src/site/legalReadiness'
import { readClassroom, availableSales } from '../src/telegram/classroom'
import { telegram } from '../src/telegram/api'
import { readLaunch, revision } from '../src/telegram/config'
import { connectBot, poll, refundPayment } from '../src/telegram/poll'

async function main() {
  const args = process.argv.slice(2)
  if (args.length === 0 || args.join(' ') === '--review') {
    const classroom = await readClassroom(process.env.BOT_CLASSROOM_DIR)
    const info = availableSales(readLaunch(process.env.BOT_REVIEW_JSON), classroom)
    const launch =
      process.env.BOT_SUPPORT_ONLY !== '1' && info?.bot === process.env.BOT_USERNAME ? info : null
    console.log(
      JSON.stringify({
        legalRevision: legalReadiness().revision,
        contentRevision: revision,
        classroomRevision: classroom?.revision ?? null,
        classroomSales: !!launch?.sales?.classroom,
        enabled: !!launch,
        support: !!launch?.support,
        sales: !!launch?.sales,
      }),
    )
    return
  }
  const refund = args.length === 2 && args[0] === '--refund' && args[1] === '--confirm'
  if (!refund && (args.length !== 1 || args[0] !== '--run')) throw Error()
  const settings = z
    .object({
      BOT_DATABASE_URI: z.string().regex(/^postgres(?:ql)?:\/\/\S+$/),
      BOT_TELEGRAM_TOKEN: z.string(),
      BOT_USERNAME: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{1,28}bot$/i),
      BOT_LEDGER_SECRET: z.string().length(43),
    })
    .parse(process.env)
  const db = new Client({
    connectionString: settings.BOT_DATABASE_URI,
    statement_timeout: 1600,
    connectionTimeoutMillis: 5000,
  })
  const api = telegram(settings.BOT_TELEGRAM_TOKEN)
  if (!refund) api.classroom = await readClassroom(process.env.BOT_CLASSROOM_DIR)
  let stop = false
  const close = () => {
    stop = true
  }
  db.on('error', close)
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
  try {
    await db.connect()
    const book = await connectBot(db, api, settings.BOT_USERNAME, settings.BOT_LEDGER_SECRET)
    if (refund) return await refundPayment(api, book, process.env.BOT_REFUND_REF)
    const review = () => {
      const launch = readLaunch(process.env.BOT_REVIEW_JSON)
      return launch?.bot === settings.BOT_USERNAME ? launch : null
    }
    if (!review() && process.env.BOT_SUPPORT_ONLY !== '1') throw Error()
    let next = 0
    while (!stop) {
      if (Date.now() >= next) {
        await db.query('SELECT sealife_bot.expire_offers()')
        next = Date.now() + 3600000
      }
      await poll(db, api, book, () => (process.env.BOT_SUPPORT_ONLY === '1' ? null : review()))
    }
  } finally {
    await db.end()
  }
}

main().catch(() => {
  console.error(
    'Bot stopped. Review configuration, outstanding charges and delivery before restarting.',
  )
  process.exitCode = 1
})

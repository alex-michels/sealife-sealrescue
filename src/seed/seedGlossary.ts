/**
 * Идемпотентный посев глоссария (upsert по source; закреплено тестом
 * tests/int/seeds.int.spec.ts, QA-18). Логика — в ./lib. Запуск: npm run seed:glossary
 */
import 'dotenv/config'
import { getPayload } from 'payload'
import config from '../payload.config'
import { seedGlossary } from './lib'

const payload = await getPayload({ config })
try {
  const { created, updated, skipped } = await seedGlossary(payload)
  console.log(`Глоссарий: создано ${created}, обновлено ${updated} (пропущено ${skipped}).`)
} finally {
  await payload.destroy()
}

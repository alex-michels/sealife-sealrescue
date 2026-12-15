/**
 * Идемпотентный посев глоссария (upsert по source; закреплено тестом
 * tests/int/seeds.int.spec.ts, QA-18). Логика — в ./lib. Запуск: npm run seed:glossary
 */
import 'dotenv/config'
import { getPayload } from 'payload'
import config from '../payload.config'
import { seedGlossary } from './lib'
import { glossaryTerms } from './glossaryTerms'

const payload = await getPayload({ config })
try {
  const { created, updated } = await seedGlossary(payload)
  console.log(`Глоссарий: создано ${created}, обновлено ${updated} (всего ${glossaryTerms.length}).`)
} finally {
  await payload.destroy()
}

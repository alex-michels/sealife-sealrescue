/**
 * Идемпотентный посев демо-контента M1 (Content + Species + Games), RU/EN.
 * Запуск: npm run seed:m1. Логика — в ./lib;
 * идемпотентность и локали закреплены тестом tests/int/seeds.int.spec.ts (QA-18).
 */
import 'dotenv/config'
import { getPayload } from 'payload'
import config from '../payload.config'
import { seedM1 } from './lib'

const payload = await getPayload({ config })
try {
  const { content, species, games } = await seedM1(payload)
  console.log(
    `M1 seed: content +${content.created}/~${content.updated}, species +${species.created}/~${species.updated}, games +${games.created}/~${games.updated}.`,
  )
} finally {
  await payload.destroy()
}

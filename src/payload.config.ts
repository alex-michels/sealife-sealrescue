import { buildConfig } from 'payload'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import type { CollectionConfig } from 'payload'
import path from 'path'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { guardStaffStrategies } from './auth/staffAuthentication'
import { Users } from './collections/Users'
import { RescueCenters } from './collections/RescueCenters'
import { Content } from './collections/Content'
import { withCatalogTranslations } from './hooks/catalogTranslations'
import { Species } from './collections/Species'
import { Quizzes } from './collections/Quizzes'
import { DailyStreaks } from './collections/DailyStreaks'
import { Games } from './collections/Games'
import { QuizRounds, QuizScores } from './collections/QuizScores'
import { GameScores } from './collections/GameScores'
import { Sources } from './collections/Sources'
import { Glossary } from './collections/Glossary'
import { AgentProposals, AgentRuns } from './collections/Agents'
import { ConsentEvents } from './collections/ConsentEvents'
import { UserSubmissions, Reactions } from './collections/Community'
import { RescueGuidance } from './globals/RescueGuidance'
import { SectionContent } from './globals/SectionContent'
import { isEditor } from './access/roles'
import { variantHooks } from './media/variantHooks'
import { mediaDirWarning, mediaStaticDir } from './media/storage'
import { leaderboardSubmit, leaderboardRead, leaderboardStart } from './endpoints/leaderboard'
import { withContentAdminAudit } from './hooks/contentAdminRun'
import { contentAdminEndpoint } from './endpoints/contentAdmin'
import { gameConfigRead } from './endpoints/gameConfig'
import { locales, defaultLocale, localeLabels } from './i18n/config'
import { ModerationEvents } from './collections/ModerationEvents'
import { staffView } from './admin/staffView'
import { en } from '@payloadcms/translations/languages/en'
import { ru } from '@payloadcms/translations/languages/ru'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

/**
 * Медиа: alt-текст локализован и обязателен для accessibility (WCAG/EAA) + SEO.
 *
 * **CR-04.** `staticDir` задан ЯВНО и абсолютным путём (см. `src/media/storage.ts`): без него
 * Payload резолвил каталог загрузок от рабочего каталога процесса, а в проде это симлинк на
 * каталог релиза, который деплой пересоздаёт с `--delete` и подчищает `rm -rf`. Загрузки
 * исчезали бы на следующем деплое, причём локально всё работало бы идеально.
 *
 * `imageSizes` + `formatOptions` дают srcset и заодно снимают приватностный хвост: без
 * пережатия оригинал отдавался байт-в-байт вместе с EXIF, включая GPS с телефона. Sharp
 * метаданные в вывод не переносит, поэтому пережатие оригинала — и есть очистка.
 */
const mediaDir = mediaStaticDir(path.resolve(dirname, '..'))

/** Один формат на оригинал и на все производные — повторяется, потому что не наследуется. */
const WEBP = { formatOptions: { format: 'webp' as const, options: { quality: 82 } } }

// CR-18: решение о предупреждении принимает `mediaDirWarning` — по РЕЗУЛЬТАТУ резолва, а не по
// отсутствию env. Прежняя инлайновая проверка смотрела только на `!process.env.MEDIA_DIR`, из-за
// чего случай «MEDIA_DIR задан, но ведёт внутрь releases/» проходил молча, а `isEphemeralMediaDir`
// не вызывалась вообще. Громкий отказ живёт в шаге деплоя, здесь — предупреждение (см. storage.ts).
const mediaWarning = mediaDirWarning(mediaDir)
if (mediaWarning) console.warn(mediaWarning)

const Media: CollectionConfig = {
  slug: 'media',
  hooks: variantHooks(mediaDir),
  upload: {
    staticDir: mediaDir,
    // Только изображения: коллекция обслуживает обложки, а не файловый хостинг.
    mimeTypes: ['image/*'],
    // Пережимаем оригинал: ограничивает вес и убирает EXIF (в т.ч. GPS) — sharp не переносит
    // метаданные в вывод. `withoutEnlargement` не даёт растянуть маленькую картинку.
    resizeOptions: { width: 2400, height: undefined, withoutEnlargement: true },
    ...WEBP,
    // Производные под реальные точки рендера: карточка в сетке, тело статьи, hero.
    // ⚠️ `formatOptions` НЕ наследуется от верхнего уровня — его надо повторить на каждом размере.
    // Без этого оригинал сохранялся в webp, а все производные (то есть ровно те файлы, которые и
    // отдаются в карточках) оставались в исходном формате: обнаружено по именам на диске
    // `…-800x533.jpg` рядом с `….webp`.
    imageSizes: [
      { name: 'thumbnail', width: 400, withoutEnlargement: true, ...WEBP },
      { name: 'card', width: 800, withoutEnlargement: true, ...WEBP },
      { name: 'hero', width: 1600, withoutEnlargement: true, ...WEBP },
    ],
    focalPoint: true,
    crop: true,
  },
  // Явный access (SEC-07): без него Payload по умолчанию пускал в create/update/delete
  // ЛЮБОГО залогиненного, включая agent — нарушение инварианта «delete никогда не agent».
  access: { read: () => true, create: isEditor, update: isEditor, delete: isEditor },
  fields: [
    {
      name: 'deliveryKey',
      type: 'text',
      access: { create: () => false, update: () => false },
      admin: { hidden: true },
    },
    {
      name: 'alt',
      type: 'text',
      localized: true,
      required: true, // Accessibility (WCAG 2.1 AA / EAA) + SEO — обязательно, а не на словах.
      admin: { description: 'Accessibility (WCAG 2.1 AA / EAA) + SEO. Заполнять обязательно.' },
    },
  ],
}

export default buildConfig({
  onInit: guardStaffStrategies,
  serverURL: process.env.SERVER_URL,
  plugins: [
    staffView('seoAudit', 'seo-audit', 'SeoAudit'),
    staffView('moderation', 'moderation', 'Moderation'),
    staffView('translations', 'translations', 'Translations'),
  ],
  // CR-04: без явной передачи sharp Payload пишет предупреждение в лог и МОЛЧА игнорирует
  // imageSizes / resizeOptions / formatOptions — производные не генерируются, а оригинал
  // сохраняется как есть, вместе с EXIF. Пакет в зависимостях был; не хватало этой строки.
  sharp,
  admin: {
    user: 'users',
    importMap: { baseDir: dirname },
    components: {
      afterNavLinks: ['/app/(payload)/admin/components/ProposalReviewLink#ProposalReviewLink'],
      views: {
        agentReview: {
          Component: '/app/(payload)/admin/components/ProposalReviewView#ProposalReviewView',
          path: '/agent-review',
        },
      },
    },
  },
  editor: lexicalEditor(),
  collections: [
    Users,
    withCatalogTranslations(RescueCenters),
    Content,
    withCatalogTranslations(Species),
    withCatalogTranslations(Quizzes),
    DailyStreaks,
    withCatalogTranslations(Games),
    GameScores,
    QuizScores,
    QuizRounds,
    Sources,
    Glossary,
    AgentProposals,
    withContentAdminAudit(AgentRuns),
    UserSubmissions,
    ModerationEvents,
    Reactions,
    ConsentEvents,
    Media,
  ],
  globals: [SectionContent, RescueGuidance],
  endpoints: [
    leaderboardStart,
    leaderboardSubmit,
    leaderboardRead,
    gameConfigRead,
    contentAdminEndpoint,
  ],
  localization: {
    // Контент-локали берутся из единого источника (src/i18n/config.ts): ru/en.
    locales: locales.map((code) => ({ code, label: localeLabels[code] })),
    defaultLocale,
    // CR-01: выключено СПЕЦИАЛЬНО. С fallback документ, написанный только на исходной локали,
    // возвращался заполненным при запросе другой — исходный язык выдавал себя за перевод
    // (нарушение инварианта №3). Глобально, а не по запросу: у смонтированного REST/GraphQL
    // локаль задаёт клиент, и опт-аут по месту там недостижим — у `glossary` `read: () => true`,
    // и русские `note`/`variants` уезжали как английские.
    // ⚠️ Это меняет ДЕФОЛТ, а не запирает дверь: явный `?fallback-locale=ru` Payload всё ещё
    // обслуживает. Публичные страницы закрыты гейтом `translatedWhere()` (src/i18n/translated.ts).
    // Цена для админки проверена: Document/List-вью Payload и так читают с `fallbackLocale: false`,
    // а локализованных `array` с required/minRows и локализованных `number` в схеме нет.
    fallback: false,
  },
  // CR-17: интерфейс админки — RU/EN. Немецкий браузер/старая de-cookie → fallback en.
  // Это НЕ контент-локализация (та — в `localization` выше).
  i18n: {
    supportedLanguages: { en, ru },
    fallbackLanguage: 'en',
  },
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URI || '' },
  }),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
})

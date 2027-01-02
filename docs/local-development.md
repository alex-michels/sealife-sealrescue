# Локальная разработка

Краткий быстрый старт — в корневом [`README.md`](../README.md). Здесь — детали для разработки.

## Требования
- Для сборки, разработки и сидов используем **Node 24.22.3+ в ветке 24** (`.nvmrc`). Минимум
  задают [требования Payload](https://payloadcms.com/docs/getting-started/installation).
  Если 24-я ветка уже установлена, проверьте `node -v` и обновите её через менеджер версий.
- **npm** и `package-lock.json` общие для разработки и CI. Установка из чистого checkout — `npm ci`.
  Основные версии — Payload 3.97.0, Next.js 16.5.3, React 19.3.1, Tailwind CSS 4.3.5.
  GraphQL остаётся на 16 по требованиям Payload, TypeScript на 6 по требованиям
  `eslint-config-next`, ESLint на 9 для совместимости с `eslint-plugin-react`.
- Скрипт очистки устаревшей локали и тест восстановления схемы напрямую используют `pg`.
  Драйвер и типы закреплены на 8.20.0, как в адаптере Payload. Переход на 8.23.1 отдельно от адаптера добавляет вторую копию обоих пакетов.
- **Postgres с PostGIS** (поле `rescue-centers.location` использует `geometry`).
  Локально доступен Docker Compose, для облачной БД выбирайте регион EU/EEA.

## SEC-11

Проверка 01.01.2027 по [реестру npm](https://www.npmjs.com/), [требованиям Payload](https://payloadcms.com/docs/getting-started/installation), [срокам поддержки Node](https://nodejs.org/en/about/previous-releases) и [образам PostGIS](https://github.com/postgis/docker-postgis).

- Для Node 24 LTS актуальна 24.24.0, минимальная версия проекта остаётся 24.22.3. Сборка, пример Docker и Ansible используют одну ветку. На VPS фактический runtime требует отдельной проверки перед развёртыванием.
- GraphQL 16.16.0 соответствует диапазону `^16.8.1` у Payload. GraphQL 17 в этот диапазон не входит. Для Monaco закреплён DOMPurify 3.5.3. Пересмотрите override при обновлении Monaco. Встроенный Phaser в Seal Run уже на 4.3.0.
- В отдельной сборке Seal Hunt используются Wrangler 4.177.0 и rimraf 6.1.7. Для Miniflare закреплён ws 8.23.4. Перепроверьте это ограничение при переходе на новую версию Wrangler через npm audit в отдельной копии игры. Проверяйте `npm run build` в чистой временной копии папки игры. Не устанавливайте пакеты внутрь каталога, который отдаёт публичный сервер. Команда deploy при проверке версий не нужна.
- Контейнер проверки восстановления закреплён по новому digest PostGIS 18/3.7 Alpine. Перед эксплуатацией загрузите его по инструкции [резервного копирования](postgres-backup.md). Версия хранилища БД не меняется.
- Проверка `npm run test:unit -- stack-compatibility` сверяет связанные версии, текущую линию Node и образы восстановления. Для контрольной установки используйте `npm ci --strict-peer-deps --engine-strict`. Повторите `npm audit` и `npm audit --omit=dev` после объединения с исправлениями Dependabot.

## ENV (`.env`)
```
DATABASE_URI=postgres://user:password@127.0.0.1:5432/sealife-sealrescue   # или полный URI Neon/Supabase (EU)
PAYLOAD_SECRET=<длинная случайная строка>                                  # подписывает в т.ч. play-token лидерборда
NEXT_PUBLIC_PLAUSIBLE_SRC=                                                  # пусто = аналитика и consent-баннер выключены
SERVER_URL=http://localhost:3000                                           # serverURL Payload (опц. в dev)
```
Секреты не коммитим; `.env.example` — без значений. На разных окружениях `PAYLOAD_SECRET` **должен
отличаться** (см. [DEPLOYMENT.md](DEPLOYMENT.md)).

## Запуск
```bash
npm ci
cp .env.example .env     # заполнить значения
npm run dev              # Next + Payload; схема БД синхронизируется push-режимом (dev)
```
- Публичный сайт: `http://localhost:3000/ru` (или `/en` — контентных локалей две). По умолчанию
  открывается **sealife**; **sealrescue** — `http://localhost:3000/ru?site=sealrescue`.
- Префикс `/de` — **legal-only**: резолвятся лишь `/de/legal-notice` (Impressum), `/de/privacy`
  (Datenschutz), `/de/cookies`, `/de/terms`; любой контентный `/de/...` отдаёт 404. Немецкого UI
  больше нет — обвязка этих страниц рендерится по-английски, немецкими остаются сами обязательные
  документы. **TODO (EU-06):** оставлять ли немецкие legal-страницы вообще — на юрпроверку.
  Подробности — [localization.md](localization.md).
- Админка: `http://localhost:3000/admin` (первый запуск предложит создать `admin`-пользователя).

### ⚠️ Ловушка: `npm run build` и `npm run dev` делят один `.next`

**Симптом.** Часть роутов начинает отдавать **404 — нашу собственную `not-found.tsx`**, хотя код и
данные в порядке. Наблюдалось 2026-07-26: `/en/games` и `/en/species` отдавали 404, тогда как
`/en/articles`, `/en/memes`, `/en/quizzes` — 200. Тот же URL при этом отвечал то 200, то 404 по
мере того как dev-сервер до-компилировал сегменты.

**Причина.** Прод-сборка и dev-сервер пишут в один каталог `.next`. Если их чередовать (а именно
это происходит при отладке e2e: `npm run build` → `CI=1 playwright test` → снова `npm run dev`),
манифесты роутов расходятся, и сервер обслуживает устаревший бандл.

**Как отличить от настоящей регрессии** — три признака, любой из которых почти наверняка означает
именно эту ловушку:
* 404 нестабилен: тот же URL отвечает то 200, то 404;
* CI зелёный, а локально красное — CI собирает с нуля на каждый прогон;
* **навигация подсвечивает раздел, который отдаёт 404.** Самый показательный признак:
  `SectionNav` — клиентский компонент и читает `sectionDefs` из клиентского бандла, а route guard
  зовёт `getSection()` на сервере. «Клиент знает про раздел, сервер — нет» = серверный бандл
  устарел, потому что оба берут набор разделов из одного `src/site/sections.ts`.

**Лечение.** `npm run devsafe` (чистит `.next` и поднимает dev).

**Проверка, что это не код.** Прежде чем чинить «баг», убедиться, что данные на месте
(`curl -s 'http://localhost:3000/api/games?locale=en&depth=0'`) и что unit-тест структуры разделов
(`tests/unit/sections-legal.unit.spec.ts`) зелёный. Если оба в порядке, а `nav-smoke.e2e.spec.ts` в
CI зелёный — код не при чём.

**Почему не разнесли каталоги.** Отдельный `distDir` для прод-сборки убрал бы ловушку совсем, но
поменял бы пути в `deploy/`, `deploy.yml` и systemd-юните. Пока сочтено, что цена выше пользы:
ловушка ловится за минуту по признакам выше. Если начнёт повторяться — заводить задачу.

## Скрипты
| Команда | Что делает |
| --- | --- |
| `npm run dev` | Next + Payload в dev |
| `npm run devsafe` | то же, с чисткой `.next` — лечит «залипший» кэш, в т.ч. ловушку `build` × `dev` выше |
| `npm run build` / `npm start` | прод-сборка / запуск (`build` поднимает heap до 8 GB) |
| `npm run generate:types` | сгенерировать `src/payload-types.ts` — **после изменения схемы** |
| `npm run generate:importmap` | пересобрать import map админки |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` (гоняется и в CI на каждый PR) |
| `npm run seed:baseline` | посев обязательного MUST-HAVE минимума (сейчас: строка `games` для лидерборда) — нужен на любой свежей БД, иначе `unknown_game` |
| `npm run seed:glossary` | посев глоссария/translation memory (идемпотентно) |
| `npm run seed:m1` | посев демо-контента и видов (`ru`/`en`) |
| `npm run test:unit` | Vitest, unit-слой (`tests/unit/`, чистая логика, без БД — секунды) |
| `npm run test:int` | Vitest, integration (`tests/int/`, Payload + БД) |
| `npm run test:coverage` | unit + int одним прогоном с coverage-гейтом (пороги в `vitest.config.mts`; так же гоняет CI) |
| `npm run test:e2e` | Playwright (e2e) |
| `npm run test:performance` | [Lighthouse в CI](performance-ci.md), локальный standalone-сервер |
| `npm test` | `test:unit` + `test:int` + `test:e2e` подряд |

## База данных
- **Dev — push-режим:** Payload обычно синхронизирует схему с Postgres автоматически. Полноценной
  baseline-цепочки миграций пока нет (M0-T02), но есть отдельные SQL-upgrade/repair файлы в
  `docs/migrations/`. **Перед запуском в прод** нужны baseline и управляемый rollout
  (см. [DEPLOYMENT.md](DEPLOYMENT.md)). Перед проверкой существующей БД автоматический push выключать:
  он изменяет сам объект проверки.
- После изменения коллекций/полей: `npm run generate:types`, затем ревью diff `payload-types.ts`.
- Прод-БД — self-hosted Postgres на VPS с бэкапами; dev/test — Neon (EU). Переключение — `DATABASE_URI`.

### Проверка rescue-миграции на копии (M2-T16)

Сначала определить форму существующей схемы по
[таблице выбора миграции](agents/proposal-review.md#database-rollout): legacy M2-T13 и пустое
частичное состояние M2-T16 требуют разных файлов. M2-T16 отказывается менять непустую частичную
схему, чтобы не назначить неподтверждённый статус публикации.

Для репетиции восстановить **полный** `pg_dump` в отдельную БД/ветку в EU/EEA: источник и копия
должны иметь разные connection strings. Дамп содержит staff-данные и секреты аутентификации;
держать его вне Git, не выводить содержимое/URI в логи. Использовать клиента `pg_dump` той же или
новее основной версии PostgreSQL и доступный на копии PostGIS. Подробные pre/post checks и результаты —
[протокол M2-T16](migrations/M2-T16-verification.md).

Репетиция M2-T16 выполнена на полной локальной копии в Docker (PostgreSQL 18.6 + PostGIS 3.6.4,
только localhost); исходная Neon EU-БД использовалась для read-only дампа. После успешной репетиции
миграция применена к dev, данные всех 71 таблицы не изменились. Продакшен не затронут. Локальные рабочие
файлы `.db-work/m2t16/` и `.env.m2t16.local` не коммитить.

До импорта `payload.config` задать `DATABASE_URI_TEST` на копию и `PAYLOAD_MIGRATING=true`:
это отключает Drizzle push при Payload boot, поэтому тест действительно проверяет результат SQL.
`vitest.setup.ts` перенаправит интеграционные тесты на `DATABASE_URI_TEST`; без него обычные
int-тесты используют dev-БД. Целевой `rescue-schema-repair.int.spec.ts` использует только `pg`,
требует явную `DATABASE_URI_TEST` и проверяет схему в изолированных транзакциях; Payload CRUD
проверяется отдельно, с тем же запретом push. У миграционного SQL свои `BEGIN`/`COMMIT`, поэтому для `psql`
нужен `ON_ERROR_STOP=1`, **без** `--single-transaction`.

С Payload 3.90 (**SEC-09**) у копии БД, снятой до апгрейда, нет колонки
`users.reset_password_requested_at`, а push выключен — любой Payload CRUD падает на
«column … does not exist» раньше, чем дойдёт до rescue-логики. Поэтому до тестов прогнать
аддитивную идемпотентную [SEC-09-миграцию](migrations/SEC-09-users-reset-password-requested-at.sql):
она трогает только `users` и классификацию rescue-схемы не меняет.

```powershell
# Переменные подключения заполнить локально, без записи секретов в командную историю.
$env:PAYLOAD_MIGRATING = 'true'
psql "$env:DATABASE_URI_TEST" --set ON_ERROR_STOP=1 --file docs/migrations/M2-T16-rescue-center-schema-repair.sql
psql "$env:DATABASE_URI_TEST" --single-transaction --set ON_ERROR_STOP=1 --file docs/migrations/SEC-09-users-reset-password-requested-at.sql
npm run test:int -- tests/int/rescue-schema-repair.int.spec.ts
Remove-Item Env:PAYLOAD_MIGRATING
```

Успешный запуск на копии не означает применения к исходной БД или продакшену. Обновить протокол
после проверки повторного запуска, сохранения данных и Payload draft/published поведения. Откат —
через проверенный backup/release, автоматического destructive down нет.

## Каталог и редакционные проверки

- [Проверка локального пакета и очередь для редактора](editorial/review.md) — `npm run review:check` входит в CI.
- [Работа с каталогом](rescue-centers/directory.md), [форма и ключи](reporting.md), [обход ссылок](link-checker.md).
- QA-28 входит в Vitest через `tests/unit/design-tokens.unit.spec.ts`. Он проверяет публичный TS/JSX,
  CSS и шрифты. Исключения для базовой темы и таблицы образцов ограничены местом определения.
  Динамические классы и итоговый CSS-каскад дополнительно проверяются в браузере.

## Сиды (демо-данные)
```bash
npm run seed:baseline   # обязательный минимум (games) — нужен на любой свежей БД
npm run seed:glossary   # словарь терминов/тюль-сленга (апсерт по source)
npm run seed:m1         # демо статьи/новости/мемы/виды, ru+en
```
Данные правятся в `src/seed/` (`glossaryTerms.ts`, `m1SeedData.ts`); логика записи — `src/seed/lib.ts`
(экспортируемые функции, QA-18), а `seedBaseline.ts`/`seedGlossary.ts`/`seedM1.ts` — тонкие
обёртки. Сиды идемпотентны (upsert по slug/source), это проверяет
`tests/int/seeds.int.spec.ts`. Команды сидов и `game:standalone` запускают `tsx` напрямую
на той же версии Node, что и приложение, и закрывают соединения через `payload.destroy()`.

## Перед коммитом

Полный локальный прогон **перед каждым коммитом/пушем** (правило CLAUDE.md → Dev best practices):

```bash
npm run lint          # 0 errors (warnings — по warn-политике)
npm run typecheck     # tsc --noEmit
npm run test:coverage # unit + int + порог покрытия (то же, что гоняет CI)
npm run build         # если менял фронтенд, схему Payload или конфиги сборки
npm run test:e2e      # затронутые спеки, если менял e2e-поведение
```

Красное = не коммитим.

⚠️ Этот чек-лист сам заводит ловушку `build` × `dev`: `npm run build` и `npm run test:e2e`
(поднимает прод-сборку) пишут в тот же `.next`, из которого потом читает `npm run dev`. Если после
прогона локальный сайт начал отдавать 404 на части роутов — это не регрессия, а устаревший бандл:
`npm run devsafe`. Признаки и диагностика — [§ Ловушка выше](#️-ловушка-npm-run-build-и-npm-run-dev-делят-один-next).

Изменил схему Payload → дополнительно `npm run generate:types` и помнить:
локальный `build` проходит против ТВОЕЙ БД (push уже прошёл при первом бооте), а БД, в которые
смотрят deploy-build и CI, получают схему своими шагами (`Sync DB schema` в `deploy.yml`;
`scripts/push-dev-schema.mts` в jobs `test`/`e2e`). Новое окружение без этого шага упадёт
на `relation … does not exist` (инцидент PR #53) — см. `DEPLOYMENT.md` §9.

## Тесты

> **Правило проекта: любая фича без теста — баг** (CLAUDE.md → Dev best practices). Тесты — часть
> Definition of Done: фича/бизнес-логика/изменение поведения приходит в PR вместе с тестом своего
> уровня. Изменение, валящее существующий тест, чинит код или осознанно обновляет тест в том же PR.
> Неактуальный (устаревший, скипнутый, флаки) тест — такой же баг, как его отсутствие.
> Полный план покрытия — `docs/Roadmap.md` § «QA — Качество».

**Карта уровней — что каким тестом закрывать:**

| Логика | Уровень | Инструмент / место |
| --- | --- | --- |
| Чистые функции (i18n, alias/PRNG, season-математика, `pickLocale`, sim-ядро игры) | unit | Vitest, без БД/DOM |
| Access control, хуки коллекций, endpoints (лидерборд), сиды | integration | Vitest + Payload local API + тестовая БД, `tests/int/` |
| Роутинг/страницы/UI-контракты/consent/игра в браузере | e2e | Playwright, `tests/e2e/` |
| Доступность | a11y | `@axe-core/playwright` поверх e2e (QA-26) |
| Внешний вид компонентов/токены | visual | `toHaveScreenshot` по styleguide (QA-27) |
| Скорость/CWV | perf | Lighthouse CI (QA-36), FPS-бюджет игры (QA-34) |

**Текущее состояние:**

- **Unit** — Vitest project `unit` (`tests/unit/*.unit.spec.ts`, node-env, без БД): access-матрица
  ролей, `resolveSiteId`/`pickLocale`/proxy-контракт, инварианты локалей, `t()`/`buildAlternates`,
  alias-контракт server↔client, season-математика, `factOfDay`, sections/legal/`formatDate`,
  хуки контента, **пагинация** (`pagination.unit.spec.ts` — CR-07: разбор `?page`, окно номеров,
  сохранение прочих параметров), **пути предпросмотра** (`preview-paths.unit.spec.ts` — CR-08, в т.ч. защита от
  открытого редиректа), **типы контента** (`content-types.unit.spec.ts` — CR-06: что попадает в ленту
  главной и есть ли у типа локализованная подпись), **дата публикации** (`published-at.unit.spec.ts` — CR-05: когда ставится штамп
  и когда его нельзя двигать), **владение сида** (`seed-ownership.unit.spec.ts` — CR-03, когда сид НЕ имеет
  права перезаписать запись), **актуальность перевода** (`locale-status.unit.spec.ts` — CR-15: хэш
  исходника, покрытие поле-в-поле, переходы `missing`/`stale`/`review`/`current`),
  **provenance-шкала** (`ai-badge.unit.spec.ts` — какие метки увидит читатель,
  EU-11), **биология сида** (`seed-biology.unit.spec.ts` — коды IUCN и факты, трек BIO),
  **sim-golden** (детерминизм ядра игры; обновление — `UPDATE_GOLDEN=1`, QA-30) и
  **fairness** (пороги честности по профилям экранов, QA-31). Coverage-гейт: пороги в
  `vitest.config.mts` (ratchet — только вверх).
- **Integration** — Vitest project `int` (`tests/int/*.int.spec.ts`, jsdom + setup; файлы бегут
  последовательно — `fileParallelism: false`, иначе параллельный boot Payload гоняет drizzle push
  наперегонки).
  ⚠️ **Локальная дев-БД удалённая (Neon, eu-central-1), и это иногда видно в e2e.** Хуки, которые
  поднимают Payload (`seo`, `preview`, `admin` через `seedUser`), ждут коннекта к удалённой БД;
  на «холодной» Neon это иногда превышает таймаут хука, и Playwright показывает падение как флаку
  в первом тесте файла (например «главная /ru: canonical…»), хотя сам тест ни при чём — в логе
  видно `"beforeAll" hook timeout … exceeded` на `getPayload()`. Таймауты таких хуков подняты до
  120 с, но это страховка, а не устранение причины. **В CI не воспроизводится структурно:** там
  эфемерный локальный Postgres в service-контейнере и `workers: 1`. Если мешает локально —
  поднять Postgres рядом и указать его в `DATABASE_URI`.
  ⚠️ **Два vitest-процесса против одной БД одновременно запускать нельзя** — `fileParallelism`
  закрывает гонку внутри прогона, между процессами закрыть нечем. Каждый `getPayload()` гоняет
  drizzle-push, и два push'а роняют друг друга на DDL ещё до первого теста:
  `ALTER TABLE … DROP CONSTRAINT … does not exist`, дальше вся спека уходит в skip, а `afterAll`
  падает на `payload` = undefined. Ловится по стеку: `pushDevSchema` ← `getPayload` в `beforeAll`.
  Практически: не запускать `npm run test:coverage` и `vitest --project int` одновременно, и не
  забывать про фоновые прогоны. Своя БД под каждый процесс (`DATABASE_URI_TEST`) — единственный
  способ обойти, для одиночной машины смысла нет.
  Состав: `access-matrix.int.spec.ts` — вся access-матрица из `data-model.md` (QA-13, 110
  тестов, включая инварианты №1–2 и `forceAgentDrafts`); `leaderboard.int.spec.ts` — контракт
  лидерборда, все ветки анти-чита (QA-15); `content-hooks.int.spec.ts` — `trackTranslationStatus`
  на живом Payload (QA-14); `seeds.int.spec.ts` — идемпотентность сидов + инварианты локалей
  (QA-18); `feed-types.int.spec.ts` — CR-06: лента не отдаёт служебные страницы (и фиксирует, что
  без фильтра отдавала бы); `published-at.int.spec.ts` — CR-05 на живом Payload: публикация ставит дату, правка её
  не двигает, сортировка `-publishedAt` не поднимает отредактированный старый материал;
  `seed-guard.int.spec.ts` — CR-03: опубликованная человеком запись переживает
  повторный сид, `force` осознанно возвращает демо-эталон; `media-upload.int.spec.ts` — CR-04: загрузка пишется в настроенный `staticDir` (и он
  не внутри `releases/`), производные размеры генерируются, оригинал пережат в webp без EXIF.
  ⚠️ Спека с `// @vitest-environment node`: проверка типа файла в Payload идёт через
  `file-type`, а тот падает в jsdom — артефакт среды, в реальном Node загрузка работает;
  `users-unlock.int.spec.ts` — SEC-08: снять чужую блокировку может только admin;
  `users-credentials.int.spec.ts` — SEC-09: хеши паролей Payload ≤3.89 пускают и перехешируются,
  API-ключ агента аутентифицирует, но не читается никем, а SQL для БД без push создаёт колонку
  `reset_password_requested_at` ровно такой, как push. ⚠️ Обе — тоже на
  `// @vitest-environment node`: успешный `payload.login` подписывает JWT через `jose`, а тот в
  jsdom падает («payload must be an instance of Uint8Array»). Любая новая int-спека, которой нужен
  успешный вход, — туда же, иначе ошибка входа легко принимается за ожидаемый отказ;
  `provenance.int.spec.ts` — поля шкалы провенанса на живом Payload, включая локализацию
  флагов и `isEditorField` на «человек проверил» (EU-11); `locale-fallback.int.spec.ts` —
  контракт CR-01: непереведённый документ не виден в чужой локали, плюс ЗАПИСЬ измеренного
  поведения Payload (одного `fallbackLocale: false` мало — документ возвращается с пустым
  заголовком; строка локали не может существовать без заголовка, он `required`);
  `api.int.spec.ts` — smoke.
- **E2E** — Playwright (`playwright.config.ts`), `tests/e2e/`:
  - `getPayload()` кэширует default-instance на весь worker, включая следующие spec-файлы.
    В `afterAll` удалять только собственные фикстуры, **не вызывать `payload.db.destroy()`**:
    адаптер сбрасывает initialization promise, а `getPayload()` возвращает тот же кэшированный
    экземпляр без повторной инициализации. Следующий spec зависает; retry с новым worker маскирует
    ошибку (выявлено при M2-T12: preview → proposal-review).
  - `frontend.e2e.spec.ts` — контракты брендинга/роутинга: главные обеих локалей (title/h1/`lang`/свитчер),
    sealrescue через `?site=`, redirect-политика `/`, настоящие HTTP 404 + локализованная
    `not-found.tsx` (QA-04/05 — done, PR #39/#40).
  - `admin.e2e.spec.ts` — логин в админку, dashboard, списки/создание пользователя.
  - `game-standalone.e2e.spec.ts` — standalone vs iframe-режим игры (свитчер языка,
    `?lang=`, запись языка в `localStorage` только после явного выбора).
  - `game-offline.e2e.spec.ts` (QA-33) проверяет манифест и значок на сервере приложения.
    Для смены версии service worker тест поднимает свой HTTP-сервер на свободном порту
    `127.0.0.1`. Файлы игры берутся из репозитория. Доступ к внешней сети не нужен.
  - `game-leaderboard-scroll.e2e.spec.ts` (QA-07, QA-32) проходит полный раунд с подменой
    API таблицы результатов. Проверяет управление, паузу, поворот и полноэкранный режим.
  - `game-performance.e2e.spec.ts` (QA-34) измеряет частоту кадров и вес статики Seal Hunt.
    Для локального замера запустите `npm run test:e2e -- game-performance --workers=1`
    без параллельной нагрузки. В отчёт Playwright прикрепляются измерения JSON.
  - `consent.e2e.spec.ts` — TDDDG-контракт аналитики (QA-23): opt-in гейт Plausible, равнозначные
    кнопки, consent-cookie (не localStorage), отзыв через Cookie-Settings. Бежит только при
    заданном `NEXT_PUBLIC_PLAUSIBLE_SRC` (CI ставит фиктивный `.test`-URL; локально — по желанию
    в `.env`, иначе спек пропускается).
  - `seo.e2e.spec.ts` — hreflang/canonical на контентных страницах ×2 локали (`ru`/`en`) + контракт
    `sitemap.xml` (published-only, прод-домены, x-default; разделы обоих сайтов, legal с `/de`,
    включая опубликованные центры на RU/EN), `robots.txt` (per-host Sitemap, QA-20/CR-09) и соцкарточка (CR-10):
    OG/twitter, per-site иконки, отдача бренд-ассетов, JSON-LD `WebSite`/`Article`.
  - `legal.e2e.spec.ts` — legal-shell: 12 роутов ×200 (4 legal-страницы × `ru`/`en` + legal-only `de`),
    DE-заголовки (Impressum/…), draft-плашка, футер-ссылки на 6 типах страниц (QA-22).
  - `language-switcher.e2e.spec.ts` — aria-контракт свитчера, закрытие (Esc/вне/Tab), сохранение
    пути, `NEXT_LOCALE` только по явному клику (QA-24).
  - `nav-smoke.e2e.spec.ts` — обход навигации (последний пункт **M0-T19**): меню в DOM сверяется с
    `navSectionsForSite()`, каждая ссылка отдаёт 200 + непустой `<h1>`, legal-ссылки футера — 200;
    оба сайта × ru/en. Утверждений о текстах карточек нет: спека должна пережить вывод моков
    (трек **MOCK**) и работать на пустой БД.
  - `rescue-advice.e2e.spec.ts` — **контракт безопасности** страницы «нашёл тюленя» (трек BIO):
    «одинокий детёныш обычно НЕ брошен», запрет возвращать в воду, укусы/зоонозы, наблюдаемые
    признаки, порог дистанции — и **порядок блоков** (норма выше запретов). Не про вёрстку: если
    копирайт сократят, тест обязан покраснеть.
  - `preview.e2e.spec.ts` — CR-08: гейт предпросмотра. Аноним получает 401 и черновика не видит;
    внешний путь отвергается как 400 (защита от открытого редиректа), валидный путь без сессии —
    401, то есть причины отказа разделены; сотрудник видит черновик с плашкой, выход возвращает 404.
  - `report-form.e2e.spec.ts` проверяет [форму обращений](reporting.md) без email, обработку
    ошибок, запрет прямого создания и запись в БД со статусом `pending`. Модерация и лимит
    покрыты также в `tests/int/user-submissions.int.spec.ts` (QA-25).
  - `npm run test:e2e -- responsive.e2e.spec.ts language-switcher.e2e.spec.ts rescue-advice.e2e.spec.ts`
    проверяет адаптив обеих главных на 320, 390, 640, 820, 821 и 1280 CSS-пикселях, клавиатурную
    навигацию, отсутствие сдвига карточек при снижении движения и фокус в квесте (M1-T20).
    На узких экранах тест измеряет [размеры целей](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
    после загрузки шрифтов. Ссылки внутри предложений исключены, для флажков учитывается
    кликабельная подпись. До выбора согласия баннер оставляет доступной
    [кнопку в фокусе](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
    в нижней части страницы. При малой высоте окна он остаётся в потоке после футера.
  - `accessibility.e2e.spec.ts` прогоняет [axe через Playwright](https://playwright.dev/docs/accessibility-testing)
    по обоим сайтам (QA-26). Проверяются главная, список и деталь с тестовыми данными, немецкая
    legal-страница, 404, витрина на RU/EN и форма Seal Rescue. Нарушения `serious` и `critical`
    останавливают CI. Локальный запуск — `npm run test:e2e -- accessibility.e2e.spec.ts`.
    Ручная проверка клавиатуры, озвучивания и других требований WCAG 2.2 AA остаётся в EU-04.
    Витрина `/en/styleguide` или `/ru/styleguide` открывается в development.
    Для production-сборки Playwright задаёт только своему серверу `PLAYWRIGHT_STYLEGUIDE=1`,
    запросы обслуживаются только с loopback Host. У обычного production-сервера это 404.
- **CI-гейт (QA-08 + QA-09 + QA-10):** `.github/workflows/test.yml`, на каждый PR и push в `main`:
  job `test` проверяет lint, актуальность `src/payload-types.ts` после `generate:types`, типы
  и `test:coverage` (unit + int с порогами). Job `e2e` сначала создаёт схему через
  `scripts/push-dev-schema.mts`, затем выполняет `next build` и `scripts/assemble-standalone.sh`.
  Playwright запускает `node server.js` из `PLAYWRIGHT_STANDALONE_DIR` и гоняет весь
  e2e-набор на chromium headless shell (трейсы/отчёт — артефакты при фейле). Оба задания используют временный PostGIS.
  Отдельное задание `backup` [проверяет восстановление](postgres-backup.md#воспроизводимая-проверка) в контейнерах без сети с синтетическими данными. Настройки обязательных проверок задаются правилами GitHub.

```bash
npm run test:int
npm run test:e2e
```

**Конвенции:**

- Тесты детерминированы: фиксированный seed, замороженное время где нужно; фикстуры сидируются
  в `beforeAll`, без зависимости от dev-данных.
- **Изоляция БД (QA-11):** int-тесты идут в `DATABASE_URI_TEST`, если он задан в `.env` —
  заведите отдельную БД или Neon-ветку dev-БД; без него — dev-БД с громким предупреждением
  (`vitest.setup.ts`). В CI изоляция всегда полная (ephemeral Postgres на прогон). На e2e
  НЕ распространяется: Playwright тестирует сервер, который сам читает `DATABASE_URI`, поэтому
  сид (`tests/helpers/seedUser.ts`) и сервер обязаны смотреть в одну БД.
- Сеть в e2e мокируется, где внешняя зависимость не является предметом теста
  (`tests/e2e/helpers/mock-leaderboard.ts` — образец).
- **Политика флаки (QA-12):**
  - `waitForTimeout`/sleep в тестах **запрещены ESLint-правилом** (`no-restricted-syntax` для
    `tests/**` в `eslint.config.mjs`) — ждать только web-first assertions;
  - ретраи (max 2) — только в CI (`retries` в `playwright.config.ts`);
  - флакующий e2e-тест помечается тегом: `test('…', { tag: '@quarantine' }, …)` — в CI он
    исключается (`grepInvert` в конфиге) и не блокирует мерж, локально продолжает бегать;
  - карантин — не жизнь: тест чинится или удаляется **в течение недели**; неактуальный,
    скипнутый или флакующий тест — такой же баг, как его отсутствие (CLAUDE.md).
- **Новая игра** обязана с первого PR иметь: DOM-free sim-ядро, seeded golden-run,
  контрактные тесты лидерборда, e2e-смоук, fairness-пороги (QA-35; образец — Seal The Hunter:
  `core/sim.js` + `tools/fairness-sim.mjs`).

<a id="qa-29"></a>

### Состояния списков (QA-29)

`npm run test:e2e -- list-states.e2e.spec.ts` проверяет статью EN и центр RU через
реальные маршруты и Payload Local API. Тесты создают свои записи с уникальным slug
и убирают только эти записи. Для пустой выдачи используются страница за пределами
списка и фильтр по тестовому региону с требованием телефона.

Полный прогон требует отдельной одноразовой PostGIS на localhost с именем
`sealife_test` или `sealife_<имя>_test`. Укажите одинаковые `DATABASE_URI` и
`DATABASE_URI_TEST` без параметров, подготовьте схему, соберите приложение
и запускайте с `CI=true` или `PLAYWRIGHT_STANDALONE_DIR` в одном процессе.
В режиме разработки сценарии задержки и сбоя пропускаются.

Тест на время приостанавливает чтение одной таблицы в транзакции. При успешной
загрузке освобождает её сразу после отрисовки скелета. Для проверки ошибки
дожидается тайм-аута блокировки в тестовом сервере (8 с) и гарантирует откат перед
нажатием кнопки повтора. [Next.js повторно запрашивает данные через retry](https://nextjs.org/docs/app/api-reference/file-conventions/error#retry).
Приложение не содержит переключателя для создания искусственных сбоев.

При задержке сети 150 мс в Chromium измеряем [CLS](https://web.dev/articles/cls)
от видимого скелета до появления карточек и загрузки шрифтов. Граница 0,1
применяется к этому переходу в лабораторном сценарии. Значение прикладывается к
отчёту Playwright как `card-layout-shift`.

## Docker (опционально)
- `docker compose up -d` поднимает PostgreSQL 18 с PostGIS 3.7 на `127.0.0.1:5432`.
  [Образ PostgreSQL 18](https://github.com/postgis/docker-postgis) использует точку
  монтирования `/var/lib/postgresql`. Для новой базы выделен отдельный том `pgdata18`.
  Если использовали прежний Compose, **до пересоздания контейнера** сделайте `pg_dump`
  нужной базы и проверьте восстановление. Старый том `pgdata` и анонимные тома
  автоматически не переносятся. Не удаляйте их до проверки данных.
- `Dockerfile` — пример для Next standalone. CI собирает приложение непосредственно на runner,
  деплой на VPS использует systemd. См. [DEPLOYMENT.md](DEPLOYMENT.md).

## Стиль кода
- TypeScript **strict**, без `any`; внешний/агентный ввод валидировать (Zod).
- ESLint + Prettier (`.prettierrc.json`, `eslint.config.mjs`) настроены и рабочие.
  Pre-commit hook локально не установлен. Запускайте `npm run lint` до коммита.
  CI проверяет lint, типы и тесты на каждом PR (M0-T07).
- В компонентах — только **semantic-токены** (не raw `--baltic`); см. [DESIGN_BRIEF.md](DESIGN_BRIEF.md).
- Conventional commits, маленькие PR; ветка/коммит со ссылкой на ID задачи из [Roadmap.md](Roadmap.md);
  после выполнения — `[ ]`→`[x]` в Roadmap.

## Связанные доки
- [architecture.md](architecture.md) · [data-model.md](data-model.md) · [api.md](api.md) ·
  [localization.md](localization.md) · [DEPLOYMENT.md](DEPLOYMENT.md)

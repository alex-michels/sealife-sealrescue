# Модель данных (коллекции Payload)

Все коллекции собираются в [`src/payload.config.ts`](../src/payload.config.ts). Локализация — нативная
Payload: поля с `localized: true` хранят значение по локали (`en` исходная, `ru` перевод — CR-14). Контентных
локалей **две** — `ru`/`en` (источник правды — `src/i18n/config.ts`); `de` — не контентная локаль,
а legal-only роут (немецкие тексты Impressum/Datenschutz живут в `src/site/legal.ts`, не в Payload),
см. [localization.md](localization.md). `slug` канонический — **общий для локалей** и не
локализуется. Типы генерируются в `src/payload-types.ts`
(`npm run generate:types` после изменения схемы).

Доступ (RBAC) задаётся в `access` каждой коллекции через хелперы из [`src/access/roles.ts`](../src/access/roles.ts).
Роли: `admin` / `editor` / `translator` / `viewer` / `agent`. Подробно про роли — в [agents.md](agents.md).

## Контент

### `content` — статьи / новости / мемы
Единая коллекция редакционного контента; вид задаётся полем `type` (`article`/`news`/`meme`/`page`).
Что означает каждый тип, попадает ли он в ленту главной и как подписывается на двух языках —
`src/content/contentTypes.ts` (CR-06). Таблица там исчерпывающая по union `Content['type']`:
новый тип не соберётся, пока для него не принято решение «редакционный или служебный».
`page` в ленту **не** попадает — служебные страницы (about, контакты, редполитика) живут по прямой
ссылке и в футере.
Поля: `title`*/`excerpt`/`body` (lexical) — локализованные; `slug` (canonical, общий); `coverImage`
(→`media`); `topics` (hasMany select, фильтр ленты — подписи локализуются в коде `content/topics.ts`,
НЕ через Payload-локализацию); `crossLink.rescueCenter` (relationship → `rescue-centers` — механизм
перелинковки sealife↔sealrescue, см. CLAUDE.md); `seo.metaTitle`/`seo.metaDescription` (локализованные);
**`publishedAt`** (date, `index: true`, НЕ локализовано — CR-05: дата выхода материала; ставится хуком `stampPublishedAt` при первой публикации и не двигается, ручное значение не перетирается; по нему сортируются лента главной, списки и порядок в sitemap, тогда как `lastmod` остаётся `updatedAt`), `aiGenerated` (checkbox, **устаревший** — не различает язык; заменён группой `provenance`), **`provenance`** (группа из `src/fields/provenance.ts`: локализованные `aiAssisted`/`aiTranslated`/`aiChecked`/`humanReviewed`/`reviewedBy`/`reviewedAt` + нелокализованные `sourceVerified`/`lastAgentCheckedAt`/`lastHumanVerifiedAt`; поля «человек проверил» закрыты `isEditorField`), **`sources`** (→`sources`, BIO-14); `localeStatus[]` (`locale`/`status`/`sourceHash`/`translatedAt` —
заполняется хуком `trackTranslationStatus`, см. [agents.md](agents.md)), **`translationStatus`** (select `current`/`stale`/`review`/`missing`, `index: true`, CR-15 — сводка по переводам для колонки и фильтра в списке админки; без `defaultValue`, поэтому документы старше CR-15 показывают пусто, пока их не сохранят). Drafts включены. **Доступ:**
read `readPublishedOrStaff` (публично — только `published`, staff видит черновики), create
`canCreateContent` (вкл. агентов → черновик), update `canUpdateContent` (admin/editor/**translator**/agent),
**delete `isEditor`** (агент удалять не может).

### Проверка перевода каталога (M1-T08)

У видов, квизов, игр и центров есть индексируемый статус перевода и служебная JSON-запись с хешами текста и сведениями о вычитке. Эти поля доступны сотрудникам редакции. Значения рассчитываются сервером. Виртуальный флажок подтверждения обрабатывается в RU только от editor/admin. У игр появилась локализованная группа provenance. Описание [процедуры](localization.md#проверка-переводов-каталога-m1-t08).

### `species` — «Тюленепедия»
Карточки видов ластоногих для sealife. Отдельная коллекция: `name`*/`slug` (локализованы, `slug`
canonical), `latin` (**не** локализуется — научное имя одинаково), `conservationStatus` (select IUCN:
`LC`/`NT`/`VU`/`EN`/`CR`/`DD`), `region`/`size` (локализованные), `excerpt`/`body` (локализованные),
`facts[]` (локализованный array, используется и в «Факте дня»), `coverImage`, `aiGenerated` (устаревший), **`provenance`** и **`sources`** (как у `content`), **`conservationAssessment`** (группа из `src/fields/conservation.ts`: `scope` вид/подвид/субпопуляция/региональная, `assessedEntity`, `assessmentYear`, `sourceUrl`, `listingSystem`) — без неё «VU у подвида» неотличимо от «LC у вида», и агент не может перепроверить статус (BIO-13).
Drafts + `forceAgentDrafts`. **Доступ:** как у `content`. ⚠️ **`trackTranslationStatus` сюда НЕ подключён**
(в отличие от `content`) — integrity перевода для видов пока не трекается автоматически (M1-T08).

### `quizzes` — квизы
`title`*/`slug`/`description`, `questions[]` → `options[]` (`text`, `isCorrect`), `explanation`,
`aiGenerated` (устаревший) + **`provenance`**. Drafts + `forceAgentDrafts`. **Доступ:** как у `content`.
**M1-T10:** у коллекции наконец есть публичный читатель — `_components/content/getQuizzes.ts`
(список с пагинацией, деталь по slug с предпросмотром черновика, непагинированный `quizPool` под
«квиз дня», `quizLocales` для hreflang); до этого она была осиротевшей и редактор мог опубликовать
квиз без единого изменения на сайте. ⚠️ Локализованы ЛИСТЬЯ (`title`/`description`/
`questions[].question`/`options[].text`/`explanation`), а сами массивы `questions`/`options` — НЕТ:
перевод надо писать, передавая `id` строк массива, иначе Payload пересоздаст строки и потеряет
исходный текст вместе с разметкой `isCorrect`. Прохождение — GET-форма, состояние в URL, в БД
ничего не пишется (`src/content/quiz.ts`). Отдельная кнопка [рейтинга](quiz-ranking.md) отправляет POST.
Скрытая коллекция `quiz-scores` хранит лучший счёт на доске за неделю, `quiz-rounds` — хеши использованных билетов до очистки. Прямой доступ закрыт.

**M1-T21.** В строках вопросов `card` и `sourceUrl` общие для EN и RU. Значение
`standard` или пустое поле сохраняет обычный формат. Для `myth` нужны два разных варианта,
один правильный ответ, объяснение и ссылка HTTPS без реквизитов доступа. Редактор может
сохранить неполную карточку в черновике. Перед публикацией проверяются все поля
карточки. Вопросы с неполным переводом вариантов пропускаются целиком. При применении предложения
в обеих локалях сохраняются идентификаторы вопросов и вариантов.

Перед выпуском проверить [миграцию базы](migrations/M1-T21-quiz-cards.sql)
на копии рабочей БД. Она расширяет основную и версионную таблицы без изменения
существующих вопросов. [Процедура ревью](editorial/review.md#квизы).

**M1-T22.** Для силуэта поле `card` хранит ключ `elephant`, `bearded`, `hooded` или
`ribbon`. Имена ключей совпадают с `cue` в редакционном JSON. Компонент выбирает
встроенный рисунок по ключу. Текст вопроса на каждом языке передаёт отличительные
признаки. У карточки от двух до шести разных вариантов, один верный ответ,
объяснение и источник. После M1-T21 проверить и применить
[расширение обоих перечислений](migrations/M1-T22-quiz-silhouettes.sql).

### `media`

`alt` (локализован, обязателен — WCAG/EAA + SEO) + файл. **CR-04:** `staticDir` абсолютный и вне каталога релиза (`MEDIA_DIR`, см. `src/media/storage.ts` и `DEPLOYMENT.md` §7a); оригинал пережимается в webp (снимает EXIF/GPS), производные `thumbnail`/`card`/`hero`; `focalPoint`+`crop`; только `image/*`. `sharp` передан в `buildConfig` — без этого вся обработка молча игнорируется.

### `games` — мини-игры (метаданные)
Метаданные игры, не сам код: `title`*/`slug` (канонический), `excerpt`, `how` (локализованное «как
играть» — текст вне canvas, доступность), `embed` (путь к статической игре в `/public/games/<...>`,
язык передаётся через `?lang=<locale>`), `coverImage` (upload → `media`: обложка карточки в списке
игр и заставки страницы) + `showCardCover` (выкл — на карточке плейсхолдер, картинка сохраняется),
`showCover`/`coverSeed` (заставка на странице игры: загруженная обложка либо плейсхолдер по seed),
`order` (сортировка в списке), `standaloneComingSoon` (checkbox, SH-14 — kill-switch standalone-
версии: ВКЛ → прямой URL/домен игры показывает заглушку «Coming soon»; iframe на sealife.info не
затрагивается; читается публичным `GET /api/game-config?game=<slug>`, null у старых строк = игра
доступна). Чистая логика обложки карточки — `cardCover()` в `getGames.ts`
(unit-тест). Drafts + `forceAgentDrafts`. **Доступ:** как у `content`.
Отдача картинок через CDN/geo — **M0-T04**. См. [game-seal-hunter.md](game-seal-hunter.md).

### `media` — загрузки
`upload: true`. Поле `alt` — **локализованное и обязательное** (WCAG/EAA + SEO — инвариант, не «на словах»).
Определена **инлайн в `payload.config.ts`** (не отдельным файлом). **Доступ:** read публичный
(`() => true`); `create`/`update`/`delete` — editor (явный access с SEC-07, 2026-07-02).

## Globals

### `section-content` — редактируемый контент разделов (M1-T27)
Payload **global** (не коллекция): массив `overrides` — `section` (select из `sectionDefs`, не
свободный ввод), `title`/`intro` (localized: ru/en), `cover` (upload → `media`, обложка карточки
раздела в хабе на главной). **Структура разделов (slug/site/nav/hasDetail) живёт ТОЛЬКО в коде**
(`src/site/sections.ts`); рендер накладывает overrides по slug с fallback'ом на код при пустом
значении (`src/site/sectionContent.ts`, чтение с `fallbackLocale: false` — пустой en НЕ подменяется
русским override'ом). Строки с неизвестным slug игнорируются → БД дополняет, но не может
создать/сломать раздел. **Доступ:** read публичный, update — editor/admin (create/delete у globals
нет). Закреплено тестами: `tests/unit/section-content.unit.spec.ts` +
`tests/int/section-content.int.spec.ts`.

### `rescue-guidance` — инструкции Seal Rescue и квест (M2-T01, M2-T15)

[Глобал](../src/globals/RescueGuidance.ts) хранит локализованные строки EN и RU для
главной страницы, инструкции и пяти сценариев квеста. Каждое поле вмещает до 1000 символов.
Заголовки и вводные абзацы разделов остаются в `section-content`. Порядок шагов, сценариев
и назначение ответов заданы в коде. Читать глобал могут все, изменять только editor/admin.
Изменения видны сразу после сохранения.

При [чтении](../src/rescue/readGuidance.ts) отключён переход на другую локаль. Для пустого
поля инструкции или при недоступности CMS используется встроенный текст текущей локали.
В каждом сценарии нужны вопрос, два разных ответа и два пояснения. Незаполненное поле или
совпадающие без учёта регистра ответы возвращают весь сценарий к встроенной версии. В форме редактора
незаконченный сценарий сохраняет введённые значения. Чтение формы не меняет БД.
См. [инструкции для редакторов и источники](rescue-guidance.md).

## Rescue

В глоссарии есть структурная оценка статуса охраны (BIO-13). Для существующей базы см.
[источники, миграцию и правила обновления полей](migrations/BIO-13-glossary-conservation.md).

### `rescue-centers` — справочник центров

**M2-T13:** в схеме коллекции включены native drafts/versions. Публичное чтение — только published;
staff читает drafts. `status` описывает состояние центра (PostgreSQL
`rescue_center_operating_status`), `_status` — draft/published (отдельный
`enum_rescue_centers_status`). Применение agent-proposal создаёт только draft и сбрасывает его
проверочные отметки; Publish делает человек.

**M2-T16, аудит 2026-10-11:** dev-БД расходилась с этой схемой: не было основной `_status`,
`status` использовал старый enum, обязательные поля ещё имели `NOT NULL`, а существующие таблицы
версий не имели нужных FK/индексов. Все таблицы центров и их версий были пусты. Подготовлена
[защищённая миграция пустого промежуточного состояния](migrations/M2-T16-rescue-center-schema-repair.sql);
проверена на полной локальной копии (71 таблица, 16 тестов) и применена к dev Neon EU.
Контрольные суммы всех данных dev остались неизменными; prod не затронут. Эта миграция не публикует
и не создаёт записи, а при
неоднозначных данных останавливается. Старую M2-T13 применять только к настоящей legacy-схеме;
[выбор миграции и rollout](agents/proposal-review.md#database-rollout),
[результат проверки](migrations/M2-T16-verification.md). Baseline-цепочка миграций остаётся M0-T02.

**BIO-15.** Для существующей базы после приведения схемы к состоянию M2-T16 предусмотрена
[миграция центров и глобала инструкций](migrations/BIO-15-rescue-guidance.sql).
Она расширяет схему, сохраняя контакты и историю версий. Поля существующих центров
не получают автоматического подтверждения, тексты инструкций в CMS остаются незаполненными.

В [схеме центра](../src/collections/RescueCenters.ts) обязательны `name`, уникальный `slug`,
`country` и `status`. Название, адреса, номера и URL общие для обеих локалей.

| Данные | Поля и правила |
| --- | --- |
| География | `region`, `address`, `location` (точка `[lng,lat]`). При `dispatchOnly=true` карточка показывает предупреждение о выезде специалистов и скрывает маршрут независимо от наличия координат. |
| Контакты | `email`, `phone`, выделенная линия `emergencyPhone`, `website`, `socialLinks[]` с `platform` и `url`. Фильтр `phone=1` учитывает оба телефона, `emergency=1` только выделенный. |
| Тип организации | `operatorType` принимает `government`, `ngo`, `other` или `unknown` по умолчанию. |
| Языки работы | `operatingLanguages` допускает несколько значений из `ru`, `en`, `de`, `other`. Они описывают работу центра и не меняют локали сайта. |
| Локализованные поля | Описание `description` (richText), часы работы `operatingHours` и зона обслуживания `serviceArea` (textarea). Без перевода пропускается конкретное поле, контакты остаются доступны. |
| Состояние | `status` принимает `active`, `unconfirmed`, `needs_check` или прежнее `link_broken`. Доступность сайта хранится отдельно в `websiteStatus` (`unknown`, `working`, `broken`). `broken` и прежнее `link_broken` скрывают ссылку. |

Для общего статуса `active` в публичном каталоге нужны `status=active`, `verificationScore` от
0,8, `verifiedByHumanAt` за последние 90 дней и хотя бы один официальный HTTPS-источник
из `sources[]` с `trustLevel` от 0,8 и `lastFetchedAt` за те же 90 дней.
Иначе запись с `status=active` показывается как `needs_check`. Даты `lastCheckedAt`
и `verifiedByAgentAt` не заменяют проверку человеком.

**Проверки полей.** Массив `fieldChecks[]` вмещает до 13 строк. Для `operatingHours` и
`serviceArea` задают `scope=en` или `scope=ru` в текущей локали. У `phone`, `emergencyPhone`,
`website`, `address`, `location`, `dispatchOnly`, `operatorType`, `email` и `socialLinks`
область проверки общая (`scope=shared`). Каждая строка содержит `field`, `scope`,
`source` (связь с `sources`), `checkedAt`, `confidence` (0–1) и вычисляемый `fingerprint`.
Чтение самого массива в API разрешено только editor/admin. Сервер каталога отдельно
запрашивает проверки опубликованных записей и сопоставляет их по ID центра и `updatedAt`.
При расхождении версий все поля считаются неподтверждёнными. Карточка получает список
`verifiedFields` без служебных строк проверок.

Сервер включает поле в `verifiedFields` только у подтверждённого центра, если для данной
пары `field` и `scope` есть ровно одна проверка с `confidence` от 0,8. Её источник должен
входить в `sources[]` центра и иметь `type=official`, допустимый HTTPS-адрес и `trustLevel`
от 0,8. Даты `checkedAt` и `lastFetchedAt` должны попадать в последние 90 дней,
будущие даты исключены. Для сайта дополнительно нужна доступная к показу ссылка.
При замене `website` хук сбрасывает `websiteStatus` в `unknown`, если в поступивших данных
не указано `broken`.

Хук [bindFieldChecks](../src/rescue/verification.ts) связывает проверку с конкретным
значением, идентификационными данными центра, полем, областью проверки, временем,
оценкой уверенности, ID и полным URL источника через SHA-256. Для `socialLinks` учитывается
последовательность пар `platform` и `url`. При неизменном времени проверки хук сохраняет
прежний отпечаток. Если он не совпадает с текущим, отметка подтверждения снимается.
См. [пример для редактора и условия показа](rescue-centers/directory.md).

**Доступ.** `readPublishedOrStaff` разрешает публике читать опубликованные версии,
сотрудникам также доступны черновики. Создавать, изменять и удалять центры могут только
editor/admin (`isEditor`). Агент предлагает изменения через `agent-proposals`.
Контакты из более слабого источника требуют проверки человеком до замены подтверждённых данных.

## Сообщество (UGC) и реакции — `src/collections/Community.ts`

### `user-submissions` — заявки/нотисы
UGC всегда на премодерации. Минимум данных: **email НЕ запрашиваем**, только опциональный `contactHandle`
(ник TG/VK), если человек хочет ответ. Поля: `summary`, `submissionType`, `content`*, `relatedCollection`/
`relatedId`, `contactHandle`, `status` (`pending`/`approved`/`rejected`; **field-access
`isEditorField` на create/update** — иначе аноним мог прислать `status: approved` в публичный
create и самоодобриться; закрыто в QA-25, контракт — `tests/int/user-submissions.int.spec.ts`).
Прямые операции CRUD доступны только editor/admin. [Публичный обработчик](reporting.md)
`POST /api/user-submissions/submit` проверяет данные и лимиты, в production требует
Turnstile и отправляет заявку на премодерацию со статусом `pending`. При изменении
содержимого прошлое решение сбрасывается, включая правки через штатный CRUD.

### `moderation-events` — журнал модерации

События `submitted`, `edited`, `approved`, `rejected`, `reopened` и `deleted` привязаны к
номеру обращения. В журнале только `submissionId`, `actorId` сотрудника при наличии, `action`,
`previousStatus`, `nextStatus` и системные поля записи. Обращение и сотрудник не подгружаются.
[Доступ и миграция](reporting.md) описаны в инструкции по модерации.

### `reactions` — анонимные реакции
Для пары `key` (`content:id`) и `emoji` хранится единственный обязательный целый
счётчик `count` от нуля до `Number.MAX_SAFE_INTEGER`. Чтение публичное.
Прямое создание, изменение и удаление доступны только editor/admin.
Публичный [POST /api/reactions/increment](reactions.md) прибавляет единицу в PostgreSQL,
если материал опубликован и доступен в запрошенной локали. У RU и EN общий счётчик.
Персональные данные в коллекцию не записываются.

## Локализация / источники

### `glossary` — translation memory + словарь
`ru→перевод` для переводчиков и будущего Агента-переводчика. **Справочник, а не движок перевода «на лету»**.
Поля: `source` (ru-ключ), `translation` (локализованный), `category` (`term`/`slang`/`meme`), `variants[]`
(локализованные), `note`, `doNotTranslate`. Старт-набор — `src/seed/glossaryTerms.ts` (`npm run seed:glossary`,
идемпотентно). **Доступ:** read публичный; create/update `isStaff` (admin/editor/translator); delete `isEditor`.
Агент читает, но пишет только через `agent-proposals`.

### `sources` — источники для фактчекинга
Указание даты загрузки влияет на публичные отметки. При создании источника агентом
или переводчиком дата сбрасывается, доверие равно нулю. Только редактор или администратор
может изменять URL, тип, доверие и дату загрузки существующего источника.

URL-источники для агентов и проверки rescue-данных. `url`*, `type`, `trustLevel` (приоритет офиц. источников),
`lastFetchedAt`, `notes`. **Доступ:** read `isLoggedIn` (внутреннее), create/update `canCreateContent`/
`canUpdateContent`, delete `isEditor`.

## Игры

### `game-scores` — анонимный лидерборд
В таблице нет email, IP, аккаунтов или исходного игрового идентификатора. Недельный ключ
`playerKey` используется для дедупликации. Доска переключается сразу, а очистка старых строк
выполняется при отправке результатов. См. [условия очистки](data-inventory.md). Имя локализуемо: `nameParts` + `baseAlias` (EN) + `suffix`; `alias` — EN display
для админки. `season` (ISO-неделя). Доска **единая** — поле `board` (desktop/mobile) удалено 2026-07-03
(консистентность с Seal Run, см. [game-seal-hunter.md](game-seal-hunter.md) § Fairness).
**Доступ.** Прямое чтение и запись доступны только `isEditor`. Публичный рейтинг и отправка очков идут через
валидирующий server-authoritative endpoint (local API, overrideAccess). См. [api.md](api.md) и
[game-seal-hunter.md](game-seal-hunter.md).

**SR-09/SR-20:** в схеме есть опциональные `distance` (0…4500 м),
`livesRemaining` (0…3), `fishCollected` (0…2000), `courseSeed` и
`levelsCompleted` (0…5). У существующих Hunter-строк они null/omitted.
Сервер выводит агрегаты из проверенных глав, courseSeed — из подписанного токена.
Run score ≤494500 (API cap 500000); сортировка по score и createdAt прежняя.
Лучший результат и его статистика обновляются вместе. Аддитивная миграция:
[migrations/SR-09-seal-run-scores.sql](migrations/SR-09-seal-run-scores.sql).

## Агенты — `src/collections/Agents.ts`

### `agent-proposals` — очередь ревью (сердце human-in-the-loop)
Агент СОЗДАЁТ предложение; статус approve/reject меняет ТОЛЬКО человек. Поля: `summary`*, `proposalType`,
`targetCollection`/`targetId`, `diff` (json), `evidence` (json), `sources` (relationship), `confidence`,
`status` (`pending`/`approved`/`rejected`/`applied` — **дополнительно field-access `isEditorField`**),
`reviewerNotes`, `agentRun` (relationship → `agent-runs`, привязка предложения к прогону-источнику).
**Доступ:** read `isLoggedIn`, create `canCreateContent` (вкл. агентов), **update и delete —
коллекционный `isEditor`** (не `canUpdateContent`!) — т.е. агент не может редактировать предложение
вообще после создания, не только поле `status`; field-access `isEditorField` на `status` — доп.
защитный слой, а не единственное ограничение.
Применение после одобрения создаёт или меняет только черновик. Проверяются прежние значения
и доказательства Researcher. У [новостного сигнала](agents/researcher-news.md) сохраняются цитата,
дата, связь с центром и хэши. Новость создаётся отдельно от центра. Прямое выставление applied
запрещено, применённая запись неизменяема. См. [процесс ревью](agents/proposal-review.md).

### `agent-runs` — audit log прогонов
Аудит + бюджет-контроль. `agentName` (researcher/content_admin/translator/sysadmin/seo/compliance), `status`,
`startedAt`/`finishedAt`, `proposalsCreated`, `cost` (USD), `logs` (json). Audit-логи без public-user PII;
секреты/тела запросов редактируются.
При запуске Researcher с провайдерами стоимость рассчитывается по фактическим счётчикам и тарифам
воркера. Если ответ потерян, стоимость остаётся пустой. [Бюджет](agents/researcher-budget.md)
контролируют отдельные таблицы PostgreSQL в схеме `researcher_budget`. Изменение аудита в Payload
не возвращает средства и не снимает защиту от повторного запуска.

Для [аудита](agents/compliance.md) поле `complianceWindow` уникально по началу полумесяца UTC.
Сохранение разрешено только выделенной учётной записи агента. Отчёт виден ей и редакции,
изменение или удаление через API запрещено всем ролям.

Для [SEO](agents/seo.md) действуют отдельные ограничения. Пока прогон выполняется, `logs` хранит
ID служебной учётной записи. При завершении его заменяет отчёт, проверенный по `seoReportSchema`,
или пустое значение при сбое. Результаты доступны только admin и editor. Агент завершает только
свой активный прогон. Нельзя сменить тип прогона с SEO на другой или обратно.

## Пользователи

### `users` — staff-аккаунты
Внутренние аккаунты персонала (аутентификация по email — единственное исключение из «email не собираем»;
`auth.useAPIKey: true` — у агентов свой API-ключ на аккаунт). `role` (admin/editor/translator/viewer/agent),
`email`, `displayName`. **Доступ:** create/update/delete `isAdmin`; **read — только себя, КРОМЕ `admin`**
(видит всех) — не «себя/staff» в широком смысле: editor/translator/viewer/agent не видят чужие записи
`users` вообще (least-privilege на список email). Публичных user-аккаунтов нет (вне MVP).

**API-ключ** (Payload ≥3.90, **SEC-09**) не читается никем — ни admin, ни владельцем, ни через
REST/GraphQL/local API, ни в админке: он виден один раз, в момент генерации; в БД лежит
зашифрованным (`api_key`) + HMAC-индекс для входа (`api_key_index`). Наружу отдаётся только
виртуальный `hasAPIKey`. Выдать/перевыпустить ключ может только admin (`update` = `isAdmin`), сам
агент — нет. `useAPIKey.reveal` сознательно не включён. Закреплено `tests/int/users-credentials.int.spec.ts`.

**Пароли** — PBKDF2-SHA256: новые хеши `pbkdf2-sha256-v1:…` (600 000 итераций); хеши Payload
≤3.89 (25 000 итераций, без префикса) принимаются и перехешируются при первом успешном входе.
`resetPasswordRequestedAt` — служебное поле Payload 3.90 (троттлинг forgot-password).

## Матрица доступа (read · create · update · delete)

| Коллекция | read | create | update | delete |
| --- | --- | --- | --- | --- |
| `quiz-scores`, `quiz-rounds` | — | — | — | — |
| [`daily-streaks`](daily-seal.md) | — | — | — | — |
| `content`, `species`, `quizzes`, `games` | published/staff | +agent (draft) | translator/+agent | editor |
| `rescue-centers` | published / staff drafts | editor | editor | editor |
| `media` | public | editor | editor | editor |
| `glossary` | public | staff | staff | editor |
| `sources` | logged-in | +agent | translator/+agent | editor |
| `moderation-events` | editor | только внутренний хук | — | — |
| `user-submissions` | editor | editor³ | editor | editor |
| `game-scores` | editor | editor¹ | editor¹ | editor |
| `agent-proposals` | logged-in | +agent | editor² | editor |
| `agent-runs` | logged-in, SEO только редакции, compliance только редакции и выделенному агенту | +agent с ограничениями | translator/+agent с ограничениями SEO, кроме compliance | editor, кроме compliance |
| `reactions` | public | editor | editor | editor |
| `users` | self only (admin: все) | admin | admin | admin⁴ |

¹ публичная запись — только через endpoint лидерборда (валидация + local API). · ² коллекционный `isEditor`
(агент не редактирует предложение вообще после создания, не только `status`) — доп. field-access
`isEditorField` на `status`. · ³ Публичные обращения принимаются только [через форму и её API](reporting.md).
**Инвариант: `delete` НИКОГДА не у роли `agent`.** «+agent» и «translator» в `update` идут через
`canUpdateContent`, который включает admin/editor/translator/agent одновременно — таблица не разбивает
их построчно, но обе роли реально есть везде, где стоит `canUpdateContent`.

> Вся матрица (включая read-фильтры черновиков, least-privilege чтение `users` и хук
> `forceAgentDrafts`) закреплена параметризованным int-тестом
> `tests/int/access-matrix.int.spec.ts` (**QA-13**): расхождение кода с этой таблицей валит CI.

M2-T11: агенты создают Sources с trustLevel=0; URL/type/trust существующего источника меняют только editor/admin. M2-T12/T13: applied ставится только через транзакционный apply; applied-предложения неизменяемы.
⁴ плюс `unlock` (снять блокировку после неудачных входов) — тоже только **admin** (**SEC-08**). По
умолчанию у Payload там «любой вошедший пользователь admin-коллекции» (до 3.90 — `Boolean(user)`), а
у нас в ней все роли, то есть любой вошедший — включая `agent` с API-ключом — мог сбросить
блокировку чужого аккаунта и обнулить защиту от перебора пароля (Dependabot #54,
GHSA-jg8r-5jh2-v2xj; патча у Payload нет и в 3.90.2). Закреплено `tests/int/users-unlock.int.spec.ts`.
С 3.90 блокировку снимает и успешный сброс пароля по токену из письма.

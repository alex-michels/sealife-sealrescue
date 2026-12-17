# API и маршруты

[Тюлень дня M1-T24](daily-seal.md) принимает `POST /{locale}/daily/streak` на SeaLife.

[Рейтинг квизов M1-T28](quiz-ranking.md) принимает `POST /{locale}/quizzes/{slug}/ranking` на SeaLife. Запись отдельна от API игр.

Три класса HTTP-поверхностей:

1. **Кастомные endpoints** — наш код (лидерборд игры). `src/endpoints/leaderboard.ts`.
2. **Авто REST + GraphQL Payload** — генерируются из коллекций. `app/(payload)/api/[...slug]`.
3. **Публичные страницы фронтенда** — App Router, см. [localization.md](localization.md).

> ⚠️ **В game-only окружении (публичный тест одной игры) наружу открываются ТОЛЬКО игра,
> лидерборд и `/api/game-config`.** Авто-REST Payload, GraphQL и `/admin` должны быть недоступны —
> allowlist на reverse proxy. Паттерн и его ограничения — [DEPLOYMENT.md](DEPLOYMENT.md) §4.

## 1. Лидерборд (кастомные endpoints)

**Seal The Hunter (SH-15)** использует один API в отдельной вкладке и в iframe.
Slug игры в запросах — `seal-the-hunter`. Каталог `seal-hunt-v1` содержит только статические
файлы. У каждой игры одна недельная доска для всех устройств. Параметр `board` старых
клиентов игнорируется. Правила экспедиции Seal Run описаны в конце страницы.

Сервер проверяет запросы, сохраняет лучший результат и вычисляет место игрока
(`src/endpoints/leaderboard.ts`). Клиент передаёт итоговый счёт. Проверки ограничивают
неправдоподобные результаты, но сервер не воспроизводит действия игрока.

### `GET /api/leaderboard/start?game=seal-the-hunter`

Клиент запрашивает билет после нажатия «Играть» или «Ещё раз». Ответ
`{ token, season, seed, parts }` приходит с `Cache-Control: no-store`. Одноразовый
`token` подписан HMAC и связывает игру, ISO-неделю, серверный `seed`, время выдачи и nonce.
В production для подписей билетов и cookie требуется `PAYLOAD_SECRET`. В тестах без
настроенного секрета используется случайный ключ на время жизни процесса.
Для повторной игры нужен новый билет. Лимит старта — 60 запросов за 60 секунд с IP,
отдельно от отправки счёта. При превышении сервер отвечает `429 rate_limited`.

**Идентичность и приватность.** Если действующей подписи нет, сервер выдаёт
функциональную cookie `seal_hunt_player` со случайным идентификатором и подписью
на текущую неделю. У неё `HttpOnly`, `SameSite=Lax`, `Path=/api/leaderboard` и
`Secure` в production. `Max-Age` равен времени до следующего понедельника 00:00 UTC
с округлением вверх до секунды. Повторный старт в ту же неделю сохраняет имя и срок.
Cookie Seal Run для Hunter не подходит. Чтение доски не создаёт cookie.

Имя собирается из индексов `parts` по закрытому словарю, при совпадении имён добавляется
`suffix`. В `game-scores` игрок определяется недельным хешем от `seed`, игры и сезона.
Значение cookie, исходный `seed` и IP в таблицу не записываются. Для ограничения запросов
используется скользящее окно 60 секунд. Сервер берёт последний адрес в переданном доверенным прокси `X-Forwarded-For`. В памяти счётчика остаются только HMAC и временные метки. Сервер за прокси не должен быть открыт напрямую. Аккаунт и email не нужны.

Полные строки `game-scores` доступны только редакторам и администраторам. В массиве `top` публичной доски и ответа на отправку очков доступны `rank`, `alias`, `parts`, `suffix` и `score`. Для строк с дистанцией добавляются `distance`, `fishCollected`, `livesRemaining` и `levelsCompleted`. Внутренний ключ игрока в эти ответы не входит.

Если браузер блокирует cookie, результат можно отправить по билету, но при следующем
старте сервер не узнает игрока. Счёт и идентификатор не сохраняются в `localStorage`.

### `POST /api/leaderboard`

Клиент отправляет `seed` и `token` из одного ответа `/start`. В примере игрок набрал 42 очка.

```json
{
  "game": "seal-the-hunter",
  "score": 42,
  "durationMs": 60000,
  "seed": 123456789,
  "token": "<body>.<sig>"
}
```

| Ошибка | HTTP | Условие |
| --- | --- | --- |
| `rate_limited` | 429 | Более 30 отправок за 60 секунд с IP |
| `bad_json` / `invalid_input` | 400 | Невалидный JSON или ошибка схемы Zod |
| `invalid_token` | 401 | Неверная подпись или другая игра |
| `invalid_player` | 401 | `seed` не совпадает с билетом или в билете отсутствует сезон |
| `token_age` | 422 | С выдачи прошло менее 40 секунд или более 30 минут |
| `duration_mismatch` | 422 | Заявленное время превышает возраст билета более чем на 20 секунд |
| `implausible_duration` | 422 | Время симуляции отличается от 60 000 мс, паузы в него не входят |
| `implausible_score` | 422 | Более 188 очков за раунд (3 × 60 + 8) |
| `token_used` | 409 | Билет уже использован в этом процессе |
| `unknown_game` | 404 | В `games` нет строки с таким slug |

Успешный ответ содержит
`{ alias, parts, suffix, season, resetAt, score, submitted, improved, rank, total, percentile, page, hasMore, top, rival }`.
`submitted` — результат раунда, `score` — максимум игрока за неделю. `improved` истинно
при первом результате и при строгом улучшении. Сервер возвращает первые 50 строк или меньше.

**Рейтинг Hunter.** Результаты сортируются по убыванию очков, затем по возрастанию
времени создания строки и её `id`. При равном счёте выше игрок, чья строка появилась
раньше. `rank` — номер с единицы в этом же порядке на всех страницах.
`percentile` — округлённое `100 × rank / total` в пределах 1…100.

### `GET /api/leaderboard?game=seal-the-hunter&page=1&limit=50`

Чтение возвращает текущую ISO-неделю с `Cache-Control: no-store`. Нумерация страниц
начинается с единицы, размер — от 1 до 100 строк, по умолчанию 50.

- В ответе есть `season`, `resetAt`, `total`, `page`, `hasMore` и массив `top`
  со строками `{ rank, alias, parts, suffix, score }`.
- Если в текущем сезоне есть запись игрока по cookie, ответ включает `personalBest`
  и `player: { alias, parts, suffix }`. На первой странице также приходят `rank`
  и `percentile`, даже если игрок находится дальше первой страницы.
- Без записи `personalBest` и `player` равны `null`, персональные `rank` и `percentile`
  отсутствуют. Неизвестная игра возвращает пустую доску.

**Ближайший соперник (SH-17).** Только для Hunter успешные POST и GET на любой странице
включают `rival` в формате строки `{ rank, alias, parts, suffix, score }`. Сервер берёт
соперника на одну позицию выше недельного рекорда игрока по всей доске, даже за пределами
`top`. При равном счёте подходит только строка выше по порядку рейтинга. Например, игрок
на 80-м месте получает цель с 79-го места. Более слабый повторный раунд цель не понижает.
Игроку без результата за неделю предлагается последняя строка доски. Для пустой доски,
лидера или соперника с предельными 188 очками `rival` равен `null`.

**Граница недели.** В понедельник в 00:00 UTC чтение сразу переключается на новый сезон.
Раунд, начатый в воскресенье, до истечения билета учитывается в старой неделе.
При таком POST `resetAt` указывает на уже прошедшую границу. Все строки предыдущей недели
сохраняются на первые 30 минут, чтобы завершившиеся позже раунды получили честное место.
Затем успешные отправки запускают очистку не чаще раза в час на процесс. Строки прошлой
недели младше часа сохраняются до следующей очистки.

Подробности клиента приведены в [описании Seal The Hunter](game-seal-hunter.md).

## 2. Авто REST + GraphQL Payload

Payload генерирует REST и GraphQL из коллекций (catch-all `app/(payload)/api/[...slug]/route.ts`):

- **REST:** `/api/<collection>` (find/create), `/api/<collection>/<id>` (get/update/delete),
  `/api/<collection>/<id>?locale=ru|en`. Доступ ограничен `access` каждой коллекции (см. [data-model.md](data-model.md)).
  ⚠️ **Locale-fallback выключен (CR-01).** `GET /api/content?locale=en` для документа без английского
  перевода возвращает `null` в локализованных полях, а не русский текст — раньше возвращал русский.
  Так же меняется запрос **без** `?locale=`: он больше не приводится к `defaultLocale`. Это
  сознательный дефолт, а не запрет: явный `?fallback-locale=ru` Payload по-прежнему обслуживает,
  поэтому публичные страницы полагаются не на флаг, а на гейт `translatedWhere()`.
- **GraphQL:** `/api/graphql`, playground `/api/graphql-playground`.
- **Media:** `/api/media/file/**` (см. `next.config.ts` localPatterns).

Эти маршруты исключены из `proxy.ts` matcher — Payload обслуживает их сам. Чтение публикуемого контента
публично (`read: () => true` или `readPublishedOrStaff`), запись/админ-операции — по RBAC.

## 3. sitemap.xml (кастомный Next route, не Payload endpoint)

`GET /sitemap.xml` (`src/app/sitemap.xml/route.ts`) — не Payload-endpoint и не авто-REST; отдельный Next
route handler со списком страниц для текущего домена. Главная, доступные разделы и юридические
страницы берутся из `src/site/staticPages.ts`. На SeaLife карта включает опубликованные детали
`content`, `species`, `games` и `quizzes` для доступных переводов. У ссылок есть `hreflang`
и `x-default`. Только юридические страницы доступны также на `/de`.

Каталог и опубликованные детали центров входят в обе контентные локали Seal Rescue.
См. [проверку и фильтрацию контактов](rescue-centers/directory.md). Доступ к коллекции источников
остаётся закрыт. [Публичный POST формы](reporting.md) принимает сообщения через проверку
Turnstile и отправляет их на премодерацию. Прямая анонимная запись в коллекцию закрыта.
Редакторы и администраторы [принимают решения](reporting.md) через
`POST /api/user-submissions/{id}/moderate`. Тело запроса ограничено 1 КиБ JSON.
История доступна этим же ролям через `GET /api/moderation-events`.

**OG/иконки/JSON-LD (CR-10).** `metadataBase` и полный `openGraph`/`twitter` собирает
`src/site/social.ts`; иконки и OG-картинки лежат в `public/brand/<site>/` и различаются по сайту.
JSON-LD (`WebSite` на главных, `Article`/`NewsArticle` на материалах) — `src/site/jsonLd.ts`.
⚠️ Next мержит метаданные поверхностно: страница, задавшая свой `openGraph`, замещает родительский
целиком, поэтому хелпер всегда возвращает ПОЛНЫЙ объект — иначе теряются картинка и `siteName`.

`robots.txt` — тоже динамический route handler (`src/app/robots.txt/route.ts`): per-host, указывает
на карту своего домена, закрывает `/admin` и `/api/`, но разрешает `/api/media/` (медиа отдаётся
приложением и должно индексироваться).

## 4. Route guards (фронтенд)

Жёсткие гарантии маршрутизации (инвариант, зашит в `proxy.ts` + `[locale]/layout.tsx`):

- **Контент-локали — `/ru`, `/en`** (равноправны). Нет локали в пути → авто-redirect (без forced по языку):
  русскоязычные → `ru`, все остальные (включая немецкоязычных) → `en`.
- **`/de` — legal-only route-локаль, не язык сайта.** Под ней существуют ровно четыре страницы:
  `/de/legal-notice` («Impressum»), `/de/privacy` («Datenschutz»), `/de/cookies`, `/de/terms` —
  обязанность оператора в Германии (§5 DDG / §18 MStV) не зависит от языков сайта. **Любой контентный
  путь под `/de`** (`/de/articles`, `/de/species/…`, `/de/<slug>`, главная `/de`) → **404**: layout
  валидирует `isRouteLocale`, а контентные страницы — `isLocale`. UI-строк на немецком нет, поэтому
  обвязка `/de`-страниц рендерится на английском, а сами документы остаются немецкими.
  ⚠️ **TODO (Roadmap EU-06):** нужны ли немецкие legal-страницы вообще — решает юрист-ревью.
- **Legal-роуты локализованы:** slug общий (`legal-notice`/`privacy`/`cookies`/`terms`), заголовок
  зависит от локали. hreflang у них строится отдельной функцией `buildLegalAlternates` (ru/en/de),
  а не контентной `buildAlternates` (ru/en) — см. [localization.md](localization.md).
- **404:** неизвестная локаль (не `ru`/`en`/`de`), контент под `/de` или несуществующий slug →
  настоящий HTTP 404 с локализованной `[locale]/not-found.tsx` (микрокопия различается по сайту).
  Достигается тем, что у детальных роутов нет loading-границы — подробности в
  [localization.md](localization.md) («404 и loading-границы»).
- **`/admin`** — админка Payload (staff, аутентификация по email).

> Route guards закреплены e2e-тестами `tests/e2e/frontend.e2e.spec.ts` (Roadmap **QA-04**):
> брендинг/`<html lang>` по локалям, redirect-политика, 404 по несуществующим slug и чужим разделам.

## Связанные доки
- [localization.md](localization.md) — как proxy.ts строит маршруты
- [game-seal-hunter.md](game-seal-hunter.md) — клиент лидерборда и анти-чит
- [DEPLOYMENT.md](DEPLOYMENT.md) — allowlist маршрутов для публичного теста

## Seal Run expedition API (SR-09…SR-20)

For `game=seal-run`, GET start returns `token, season, courseSeed, rulesVersion, seed, parts`
and `Cache-Control: no-store`. The signed ticket pins the issued week, rules and player.
A functional HttpOnly `seal_run_player` cookie is issued only on this explicit weekly start.
This branch is rate limited to 60 starts/minute per transient IP bucket; POST retains 30/minute.

POST retains `game, score, durationMs, seed, token` and requires `rounds` (1…5) for Run.
Each round has integer `distanceM, fishCollected, fishPoints, livesRemaining, durationMs`.
The server regenerates each pinned course and checks time bounds, reachable fish by type,
exact derived score and consecutive finished chapters. Aggregate cap: 500000 points and
750050 ms; per-round cap 150010 ms. Early runs need at least 3000 ms. A living partial
last round can be banked.

Run results are stored against the ticket's week, including a run crossing Monday 00:00 UTC.
The full previous board remains available to outstanding tickets for 30 minutes. Successful
submissions then trigger periodic cleanup. In-process nonce consumption retains the existing
single-server limitation. Plausibility checking is not a replay-based anti-cheat guarantee.

GET leaderboard adds `personalBest` for a valid Run cookie and optional row fields
`distance, fishCollected, livesRemaining, levelsCompleted`. Personalized reads are no-store.
No account, email, persistent IP log or client-side score storage is introduced.

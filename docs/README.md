# Документация — sealife-sealrescue

- [Content Admin](agents/content-admin.md) — редакционный черновик, ссылки и тексты для VK и Telegram
- Researcher — [проверка центров](agents/researcher-verification.md), [новости](agents/researcher-news.md), [бюджет и cron](agents/researcher-budget.md)
- [Инструкция и квест в CMS](rescue-guidance.md) и [проверка рекомендаций](rescue-guidance-sources.md)
- [Карта центров и управление с клавиатуры](rescue-centers/map.md)
- [Каталог и критерии проверки центров](rescue-centers/directory.md) и [кандидаты](rescue-centers/README.md)
- [Форма обращений и Turnstile](reporting.md)
- [Реакции, хранение выбора и миграция](reactions.md)
- [План статей](editorial/README.md) и [редакторская очередь](editorial/review.md)
- [Обход ссылок обоих сайтов](link-checker.md)

Технические dev-доки проекта. Стратегические/governance-доки и тех-доки лежат здесь, в `docs/`.
В корне репозитория остаются только конвенционные файлы: [`README.md`](../README.md) (быстрый старт),
[`CLAUDE.md`](../CLAUDE.md) и [`AGENTS.md`](../AGENTS.md) (правила для AI-агентов).

> **Эти доки обязаны всегда отражать текущее состояние проекта.** Любая новая фича, изменение
> бизнес-логики или иное значимое изменение документируется в соответствующем файле здесь **в том же
> PR**; удаление задокументированного — так же зеркалится (запись убрать/обновить). Док,
> рассинхронизированный с кодом, — баг. Правило закреплено в
> [`CLAUDE.md`](../CLAUDE.md) → Dev best practices → Рабочий процесс.

## Технические доки (как устроен проект)

| Док | О чём |
| --- | --- |
| [Визуальная регрессия](visual-regression.md) | Проверка 24 эталонов в Chromium на Linux (QA-27) |
| [niche.md](niche.md) | Профиль проекта и подготовка отдельной тематической сборки (M4-T08) |
| [architecture.md](architecture.md) | Общая картина: два сайта на одном Payload-в-Next, жизненный цикл запроса, провенанс, инварианты |
| [Тюль-бюро](generators.md) | Ежедневные генераторы и локальный тюлений переводчик (M1-T23) |
| [Поиск](search.md) | Meilisearch, обновление индекса, проверка и доступ к опубликованным материалам (M4-T06) |
| [share-cards.md](share-cards.md) | Карточки публикаций, квизов и игр в соцсетях, локальные шрифты и кеш PNG |
| [Недельный рейтинг квизов](quiz-ranking.md) | Участие, удаление и проверка баллов (M1-T28) |
| [data-model.md](data-model.md) | Все коллекции Payload: назначение, ключевые поля, связи, матрица доступа (RBAC) |
| [api.md](api.md) | Endpoints (лидерборд), авто-REST/GraphQL Payload, какие маршруты публичны, route guards |
| [Печать на заказ](print-store.md) | Макет сумки, согласование продавца и переход в Printify (M4-T03) |
| [Чей это след?](classroom.md) | Печать учебных карточек и выдача проверенного комплекта PDF и TXT (M4-T02) |
| [Чат с квизом](telegram.md) | Проверки запуска, Telegram Stars, подтверждение платежа, поддержка и возвраты (M4-T01) |
| [Добровольная поддержка](support.md) | Способы поддержки медиа и ограничения перед запуском |
| [Тюлень дня](daily-seal.md) | Выбор материалов, ответ и добровольная серия дней (M1-T24) |
| [Журнал решений](consent-log.md) | Выбор посетителя, отказы, сроки и проверка журнала EU-08 |
| [localization.md](localization.md) | Контентные локали `ru`/`en` + legal-only `de` (Impressum/Datenschutz), мультидомен, роутинг (`proxy.ts`), legal-роуты, hreflang/sitemap |
| [Переводчик EN → RU](agents/translator.md) | Локальная генерация перевода, глоссарий, проверка версии и цитат, ревью в Payload |
| [Переводы в Payload](localization.md#сравнение-переводов-в-payload) | Сравнение EN и RU, версия оригинала, статусы и происхождение текста (M3-T12) |
| [Мониторинг](agents/sysadmin.md) | Доступность, ссылки, Lighthouse, очереди и закрытые уведомления об инцидентах (M4-T07) |
| [Сводка владельцу](agents/owner-digest.md) | Итоги за сутки UTC и очереди модерации. Предпросмотр без отправки (M3-T05) |
| [agents.md](agents.md) | RBAC-роли, очередь `agent-proposals`, audit `agent-runs`, хуки, human-in-the-loop, безопасность |
| [Контроль безопасности и требований](agents/compliance.md) | Полумесячные сверки источников, публичных страниц и пакетов (M3-T04) |
| [agents/seo.md](agents/seo.md) | Проверка HTML, карты сайта и переводов, отчёт редактора в Payload |
| [Модерация](reporting.md#очередь-и-журнал--m3-t07) | Очередь обращений в Payload, журнал и миграция M3-T07 |
| [Пасхалки и значки](easter-eggs.md) | Три находки на главной SeaLife и скачивание значков SVG |
| [game-seal-hunter.md](game-seal-hunter.md) | Игра «Seal The Hunter»: структура, fairness, service worker, лидерборд, анти-чит, **статический бэкдроп + анимированная сцена**, финальный interstitial |
| [game-seal-hunter-worklog.md](game-seal-hunter-worklog.md) | Журнал работ: full-screen + 2:1 clamp (PR #25), fairness-харнесс, prey-решение (PR #26), **визуал-цикл: leaderboard-фиксы (#28–31) + статический бэкдроп (#32)** |
| [game-quiet-cove.md](game-quiet-cove.md) | Тихая бухта, механика, локали и тесты (M4-T05) |
| [game-seal-run.md](game-seal-run.md) | Игра «Seal Run»: side-scroll Phaser 4-раннер, свободный Y + banded-контент, сид-детерминированная трасса, лидерборд, SR-01..SR-20 |
| [game-seal-run-spec.md](game-seal-run-spec.md) | Нормативная спека механик Seal Run v1 (SR-01): единицы/детерминизм, физика free-Y, полосы, ярусы препятствий, автомат стамины, формат чанков + `generateCourse`, формула очков, серверные проверки |
| [game-seal-run-expedition.md](game-seal-run-expedition.md) | Seal Run: пять биомов, арт-концепт, источники биологии, управление и мульти-раунды |
| [seal-run-anatomy-references.md](seal-run-anatomy-references.md) | Референсы пяти игровых тюленей и региональных акул/косаток Seal Run: морда, глаза, ласты и хвост; источники и ограничения |
| [seal-run-image-performance-results.json](seal-run-image-performance-results.json) | SR-21: исходные размеры текстур, загрузки и время кадра в Chromium до/после |
| [seal-run-image-performance.md](seal-run-image-performance.md) | SR-21: WebP-атласы, очистка текстур, мобильные панорамы и сравнение памяти до/после |
| [seal-run-visual-comfort-review.md](seal-run-visual-comfort-review.md) | SR-22/23: визуальная читаемость, спокойный фон, UI, сравнение и ровный темп тренировки |
| [seal-run-comfort-results.json](seal-run-comfort-results.json) | SR-22: четыре варианта UI/фона, размеры, плотность декора и время кадра |
| [seal-run-current-comparison.json](seal-run-current-comparison.json) | Парное сравнение старой и новой физики течения: 780 пар на одинаковых трассах |
| [seal-run-expedition-balance.json](seal-run-expedition-balance.json) | Воспроизводимый отчёт 780 полных chapter-runs, SR-18/20 |
| [local-development.md](local-development.md) | Локальная разработка: prereqs, ENV, скрипты, БД push-режим, сиды, тесты, Docker |
| [Lighthouse](performance-ci.md) | Проверки загрузки и доступности на двух сайтах |
| [migrations/M2-T16-verification.md](migrations/M2-T16-verification.md) | Проверка rescue schema repair на полной копии, результаты dev-rollout, безопасный выбор миграции и перепроверка на Payload 3.90.2 (SEC-09) |

## Стратегические / governance доки

| Док | О чём |
| --- | --- |
| [Roadmap.md](Roadmap.md) | Задачи по ID (M0/M1/M2…), статусы `[ ]`/`[x]`/`[~]`/`[!]`; сквозные треки SEC/EU/**BIO**/DESIGN/QA. Последняя сверка с реализацией и тестами — 2026-12-15 |
| [seal-run-review-2026-09-10.md](seal-run-review-2026-09-10.md) | SR-аудит: причина CI failure, исправления UI/графики/валидации, проверка задач и границы rollout |
| [DESIGN_BRIEF.md](DESIGN_BRIEF.md) | Дизайн-направление (Foggy Coastal Utility), токены, типографика, компоненты |
| [Реестр AVV/DPA](processor-register.md) | Поставщики, получатели, география, договоры и проверки оператора (M0-T14 и EU-09) |
| [Карта данных](data-inventory.md) | Сбор, доступ, хранение и внешние сервисы (EU-01) |
| [Запросы на доступ и удаление](data-requests.md) | Порядок действий оператора (EU-02) |
| [legal-readiness.md](legal-readiness.md) | Проверки реквизитов и редакций правовых документов (EU-07) |
| [Регистрация и подписка](COMPLIANCE_EU_DE.md#acc-t11) | Версии текстов EN и RU и предпросмотр без сбора адресов (ACC-T11) |
| [COMPLIANCE_EU_DE.md](COMPLIANCE_EU_DE.md) | EU/DE-комплаенс: Impressum, GDPR/TDDDG, DSA, AI Act |
| [MFA для сотрудников](staff-mfa.md) | Второй фактор, ключи сотрудников, проверка сессий и восстановление доступа (M0-T15) |
| [Резервная копия PostgreSQL](postgres-backup.md) | Ежедневный таймер, проверка восстановления и прав доступа (M0-T06) |
| [media-delivery.md](media-delivery.md) | Обложки, варианты Sharp, зеркало Contabo и проверка CDN (M0-T04) |
| [Секреты](secrets.md) | SOPS, права, окружения GitHub и ротация ключей (M0-T05) |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Хостинг (Contabo VPS), [Ручной выпуск из main](releases.md) (Next standalone → Caddy + systemd), окружения (Neon dev / self-hosted prod), частное QA, отключённая альфа игры. Инфра-конфиги — [`deploy/`](../deploy/) |
| [Домены и прокси](domains.md) | Подготовка DNS, TLS, кэш и проверка Caddy (M0-T03) |
| [INFRA.md](INFRA.md) | IaC-стратегия: day‑0 vs day‑2, слои (Terraform / cloud-init / Ansible / Actions / justfile), Postgres без reinstall, media на object storage, хостинг AI-агентов (OpenClaw), секреты, дорожная карта |
| [sealife-masterplan-v1.md](sealife-masterplan-v1.md) | Исходное продуктовое видение (frozen v1) — «почему» продукта; при расхождении с остальными доками верить им |
| [sealgames-online-game-ideas.md](sealgames-online-game-ideas.md) | Брейншторм игрового портала `sealgames.online`: catchy browser game ideas, retention loops, co-op/social systems, Seal The Hunter upgrades |

> Инварианты архитектуры (агент не публикует/не удаляет, минимизация данных, две контентные локали
> `ru`/`en`, legal-only DE-роуты) — нормативно описаны в [`CLAUDE.md`](../CLAUDE.md).
> Эти доки объясняют, **как** они реализованы в коде.

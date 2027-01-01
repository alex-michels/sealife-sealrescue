# Lighthouse в CI · QA-03

Workflow [Test](../.github/workflows/test.yml) запускает `npm run test:performance` на PR и при push в main. Он использует собранный сервер Next.js и ту же одноразовую базу PostGIS, что и браузерные тесты. Данные не покидают среду проверки.

На каждом сайте [Lighthouse](https://github.com/GoogleChrome/lighthouse) проверяет главную страницу на английском и русском в профиле Desktop. Перед замером проверяются HTTP 200, отсутствие перенаправления, сайт, язык и заголовок. Аудит охватывает загрузку, доступность и SEO. При ошибке навигации, отсутствии результата или неполной оценке проверка завершается с ошибкой. Для каждой страницы в артефакте `performance-reports` сохраняется HTML-отчёт на семь дней. Отдельные бюджеты для каждого адреса предусмотрены в QA-36.

На Windows [конфигурация Next.js](../next.config.ts) включает в standalone библиотеки `libvips*.dll` для архитектуры сборки. Без них сервер не может загрузить Sharp при первом запросе к Payload. См. [правила включения файлов в Next.js](https://nextjs.org/docs/app/api-reference/config/next-config-js/output). На Linux используется обычная трассировка зависимостей.

Для локального запуска нужны чистая тестовая БД с PostGIS, Node из `.nvmrc`, установленный Google Chrome, Chromium Playwright и собранный standalone. В `DATABASE_URI` и `DATABASE_URI_TEST` укажите один и тот же адрес локальной БД с именем, оканчивающимся на `_test`. Параметры подключения через строку запроса запрещены. Используйте исключительно отдельную базу для тестов. Задайте временный `PAYLOAD_SECRET` и `SERVER_URL=http://localhost:3000`.

```sh
npm ci
npx playwright install --only-shell chromium
npx tsx scripts/push-dev-schema.mts
npm run build
bash scripts/assemble-standalone.sh "$PWD/.next/perf-standalone"
PLAYWRIGHT_STANDALONE_DIR="$PWD/.next/perf-standalone" npm run test:performance
```

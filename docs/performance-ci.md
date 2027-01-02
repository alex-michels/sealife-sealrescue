# Проверка производительности · QA-36 и QA-03

Workflow [Test](../.github/workflows/test.yml) запускает `npm run test:performance` на PR и при push в main. Playwright поднимает тот же standalone-артефакт Next.js, что и в основных браузерных тестах. База PostGIS одноразовая. Сценарий добавляет синтетическую статью в двух локалях и вымышленный центр со статусом `needs_check` без реальных контактов. После прогона он удаляет только свои записи по ID.

## Что проверяем

На каждом сайте открываем главную и детальную страницу на английском и русском. На SeaLife это статья, на Seal Rescue — карточка центра. Для каждого из восьми адресов проверяем статус ответа, сайт, язык, заголовок и отсутствие перенаправления. Ошибка измерения или отсутствие метрики прерывает тест.

| Показатель | Порог | Источник |
| --- | ---: | --- |
| Performance | ≥ 90 | Lighthouse |
| Accessibility | ≥ 95 | Lighthouse |
| LCP | ≤ 2 500 мс | Lighthouse |
| CLS | ≤ 0,1 | Lighthouse |
| INP в тестовом сценарии | ≤ 200 мс | Web Vitals в Playwright |

[Lighthouse](https://github.com/GoogleChrome/lighthouse/blob/main/docs/readme.md) проверяет загрузку с [профилем Desktop](https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md). Оценка SEO остаётся в HTML-отчёте. Тест использует аудит HTTP-статуса, отдельного порога SEO нет.

Для INP в отдельной вкладке Chromium шириной 390 px Playwright открывает меню языков нажатием, закрывает клавишей Escape и проверяет возврат фокуса. Наблюдатель [web-vitals](https://github.com/GoogleChrome/web-vitals) подключается только к тестовой странице. В приложение он не включается, данные на сторонние серверы не отправляются.

Для каждой метрики берём медиану трёх запусков по одному адресу. Провал хотя бы одного порога на любой странице завершает CI с ошибкой. Повтор упавшего теста отключён. Это лабораторная проверка регрессий. [Рекомендации Web Vitals](https://web.dev/articles/vitals) для реальных посетителей относятся к 75-му процентилю полевых данных. Набор из двух действий не характеризует весь сеанс посетителя.

## Локальные ресурсы · DESIGN-03

До навигации Playwright начинает запись запросов в окне теста. После измерения INP он проверяет размеры встроенного SVG в шапке и его скрытие от экранного диктора. Затем [FontFaceSet.load](https://developer.mozilla.org/en-US/docs/Web/API/FontFaceSet/load) проверяет все три гарнитуры на слове «Тюлень» или «Seal». У каждого шрифта должен загрузиться основной шрифтовой файл для данной письменности из локальной сборки Next. Резервный системный шрифт такую проверку не пройдёт. Запросы к Google Fonts или прямое подключение скриптов игр на этих страницах завершают проверку с ошибкой.

## Отчёты и локальный запуск

Артефакт GitHub Actions `performance-reports` доступен семь дней. Каталог каждой страницы содержит три HTML-отчёта Lighthouse и `results.json` с измерениями, медианами и нарушениями. При прерывании сбора доступны уже записанные отчёты.

В GitHub Actions поле `source` в каждом JSON содержит SHA, номер запуска и номер
попытки. Вне Actions оно равно `null`. Локальные измерения подходят для отладки.
Для [проверки выпуска](agents/sysadmin.md) нужны результаты одной попытки Test
после push в main. Старые отчёты без метаданных не подтверждают замеры выпуска.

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

Сами пороги и проверку адреса БД можно протестировать без запуска браузера командой `npm run test:unit -- performance-budgets`.

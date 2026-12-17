# Тюль-Охотник / Seal The Hunter — v1

Vanilla HTML/CSS/Canvas2D, без сборки — файлы отдаются статикой как есть. Полное техническое описание
(fairness-модель, лидерборд, анти-чит, бэкдроп, service worker) — [`docs/game-seal-hunter.md`](../../../docs/game-seal-hunter.md).
Журнал работ по фичам — [`docs/game-seal-hunter-worklog.md`](../../../docs/game-seal-hunter-worklog.md).

```
seal-hunt-v1/
├─ index.html                # разметка: HUD, canvas, overlay, board
├─ style.css
├─ game.js                   # игровой цикл, состояние, ввод-вывод
├─ i18n.js                   # словарь ru/en; язык из ?lang=, window.SealI18n
├─ manifest.webmanifest      # PWA-манифест
├─ sw.js                     # service worker (network-first, версия CACHE бампается на каждый релиз)
├─ favicon.svg
├─ core/
│  ├─ alias.js                # имя из серверных индексов
│  ├─ hunt.js                 # ежедневные задания, серии, медали и вызовы
│  ├─ leaderboard.js          # клиент лидерборда (fetch к /api/leaderboard*)
│  ├─ sim.js                  # DOM-free ядро симуляции (общее с fairness-харнессом)
│  ├─ balance.js              # тюнинг темпа/баланса + VIEW_CFG (фикс. поле 16:9 / 9:16)
│  ├─ input.js                # клавиатура/тач
│  └─ theme.js                # цвета/токены под бренд
├─ entities/
│  ├─ seal.js                 # тюлень
│  └─ prey.js                 # добыча (рыбы/кальмар/звезда)
├─ render/
│  ├─ prey-art.js             # силуэты рыб, кальмар и обе морские звезды
│  ├─ progress.js             # звания, цели, темп и график раунда
│  ├─ feedback.js             # след и эффекты поимки
│  └─ scenery.js              # процедурная сцена + опц. статический бэкдроп + бордюр
├─ assets/                    # backdrop-*, hunt.webp, cover.jpg, title-*.svg + README
└─ tools/                     # dev-only, не грузятся игрой: fairness-sim, compare-variants,
                               #   encode-image, make-placeholder-backdrop
```

После изменения файлов игры увеличьте номер `CACHE` в `sw.js`. При добавлении модуля обновите
`SHELL`. Запустите `npm run test:e2e -- game-offline` для проверки двух релизов и офлайн-запуска.
Подробнее о кешировании и игровом цикле в `docs/game-seal-hunter.md`.

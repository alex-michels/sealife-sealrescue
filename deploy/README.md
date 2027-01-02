# deploy/ — infra-as-code

Конфиги инфраструктуры для деплоя на VPS. Полный runbook (provisioning, секреты, бэкапы) —
в [`docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md).

| Файл | Назначение |
| --- | --- |
| [`Caddyfile`](Caddyfile) | Reverse proxy: авто-HTTPS + проксирование на приложение (`127.0.0.1:3000`). Профиль для `sealife.info` и `sealrescue.info` выключен. [Правила запуска и проверки](../docs/domains.md). |
| [`postgres_backup.py`](postgres_backup.py), [служба](sealife-pg-backup@.service), [таймер](sealife-pg-backup.timer) | [Копия Postgres, проверка и репетиция восстановления](../docs/postgres-backup.md) для отдельной установки оператором. |
| [`sealife-credentials@.service`](sealife-credentials@.service) | [Подготовка настроек SOPS](../docs/secrets.md) для выбранной службы. |
| [`sealife-qa.service`](sealife-qa.service) | Частный QA на 127.0.0.1:3001, отдельные пользователь, база и каталоги. |
| [`sealife.service`](sealife.service) | systemd-юнит: запускает Next standalone (`node server.js`) на `127.0.0.1:3000` из `/opt/sealife/current`. |

**Домены проекта — только `sealife.info` и `sealrescue.info` (плюс их поддомены, напр.
`sealrun.sealife.info`).** Оба сайта и игры обслуживает одно приложение; маршрутизация по хосту —
внутри Next.

[Выпуск из main](../docs/releases.md) запускается вручную. После сборки и проверки
на отдельном PostGIS новый релиз передаётся по SSH. На сервере проверяются настройки
и схема, затем запускаются служба и проверки обеих версий сайта. Сбой старта или
проверки на сервере инициирует откат приложения.

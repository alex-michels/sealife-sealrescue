# Ежедневная копия PostgreSQL и проверка восстановления · M0-T06

Пакет предназначен для будущего self-hosted PostgreSQL 18 с PostGIS в EU/EEA из [плана размещения](DEPLOYMENT.md#7-бэкапы). На окружения Neon он не устанавливается. Включение, подтверждение региона отдельного хранилища и восстановление с рабочими ролями остаются за оператором. Согласуйте сроки хранения и доступ с учётом [карты данных](data-inventory.md) и M0-T14/EU-09.

## Что выполняется ночью

[Таймер](../deploy/sealife-pg-backup.timer) запускает [службу](../deploy/sealife-pg-backup@.service) ежедневно в 02:45 UTC. После простоя `Persistent=true` позволяет восполнить пропущенный запуск. `flock` исключает параллельные запуски на одном сервере. [Скрипт](../deploy/postgres_backup.py) выполняет следующие шаги.

1. Проверяет ID и версию отдельного репозитория restic. Через локальный Unix-сокет выполняет `pg_dump` одной БД `sealife` в формате custom, включая владельцев и права объектов. Ошибка чтения или ожидание блокировки более 15 секунд прерывает операцию.
2. Считает SHA-256 и восстанавливает копию в новом PostgreSQL из образа PostGIS 18/3.7. У контейнера нет сети, bind-mount, учётных данных или доступа к рабочему PostgreSQL. `pg_restore` выполняется в одной транзакции с остановкой при ошибке. Проверяются наличие администратора в `users`, таблицы очередей, геометрия `rescue_centers.location`, PostGIS и отсутствие невалидных индексов. Пустая база до создания администратора проверку не пройдёт.
3. Только после восстановления передаёт архив в restic, который шифрует его перед записью в отдельное S3-совместимое хранилище. Скачивает без кеша `/sealife.dump` **по полному ID полученного снимка**. Сравнивает SHA-256 с восстановленным архивом.
4. Если задан срок ротации, после совпадения контрольных сумм выполняет `forget --prune` для выделенных хоста, тега и пути, затем `restic check`. До успешного чтения снимка предыдущие копии не ротируются. Сбой во время ротации требует проверки состояния репозитория.

Для небольшой БД это логическая копия с суточным интервалом. Она не обеспечивает PITR. Для более строгих требований к допустимой потере данных нужны физические копии и архивирование WAL. Роли кластера, членство, табличные пространства, настройки и ACL самой БД, конфигурацию сервера, секреты и [медиа](DEPLOYMENT.md) сохраняйте и проверяйте отдельно.

## Подготовка оператора

1. На сервере нужны Python ≥ 3.11, `flock`, systemd с `LoadCredential`, `/usr/lib/postgresql/18/bin/pg_dump`, restic 0.20 и клиент Docker. Выделите системную учётную запись и одноимённую группу `sealife_backup`. Исключите sudo и доступ к системному Docker. Настройте для неё [rootless Docker](https://docs.docker.com/engine/security/rootless/) с автозапуском после перезагрузки и сокетом `/run/user/<uid>/docker.sock`. Заблаговременно загрузите закреплённый в скрипте образ PostGIS в этот демон. Проверьте происхождение образа и поддержку ресурсных ограничений.
2. Предусмотрите место для архива в закрытом каталоге `/run/sealife-backup` и для его копии, восстановленной БД, индексов и WAL в 2 ГиБ tmpfs контейнера. Общий предел памяти контейнера составляет 3 ГиБ. Проверьте шифрование или отключение swap. Если объём или длительность приближаются к этим границам, пересмотрите схему до запуска. Лимит дочерней команды 30 минут, службы 90 минут.
3. Привяжите локальную роль PostgreSQL к системному пользователю через [peer](https://www.postgresql.org/docs/18/auth-peer.html). Согласуйте правила `pg_hba.conf` до более широких правил доступа. Пример для локального порта 5432 приведён ниже.

```text
local sealife sealife_backup peer
local all     sealife_backup reject
host  all     sealife_backup all reject
```

Создайте роль без пароля и без членства в других ролях. Подключившись именно к `sealife` как ответственный за схему, выдайте чтение. В примере `sealife_owner` означает фактического создателя объектов. Повторите настройку будущих прав для каждого создателя таблиц.

```sql
CREATE ROLE sealife_backup LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOREPLICATION NOBYPASSRLS;
GRANT CONNECT ON DATABASE sealife TO sealife_backup;
GRANT USAGE ON SCHEMA public TO sealife_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO sealife_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO sealife_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE sealife_owner IN SCHEMA public
    GRANT SELECT ON TABLES TO sealife_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE sealife_owner IN SCHEMA public
    GRANT SELECT ON SEQUENCES TO sealife_backup;
```

Для установленных служебных схем их владельцы выдают права отдельно. Применяйте только строки существующих схем. Перед следующими миграциями проверяйте новые таблицы и последовательности во всех схемах.

```sql
GRANT USAGE ON SCHEMA owner_digest TO sealife_backup;
GRANT SELECT ON owner_digest.deliveries TO sealife_backup;
GRANT USAGE ON SCHEMA researcher_budget TO sealife_backup;
GRANT SELECT ON researcher_budget.days, researcher_budget.jobs TO sealife_backup;
GRANT USAGE ON SCHEMA staff_auth TO sealife_backup;
GRANT SELECT ON staff_auth.second_factor TO sealife_backup;
```

После [установки второго фактора](staff-mfa.md) доступ только к `public` оставит
дамп без права читать `staff_auth.second_factor`. Таблица содержит служебные
данные сессий, последнего принятого шага и попыток. Сами TOTP-ключи поставляются
отдельно. Проверьте копирование до открытия входа. Для [мониторинга](agents/sysadmin.md)
с единственным представлением отдельный доступ к данным мониторинга не нужен.
[База Telegram](telegram.md) находится отдельно и не входит в эту копию.

Убедитесь, что у роли нет прав модификации, владения объектами или вызова служебных функций через `PUBLIC`. Доступ к данным включает персональные сведения и материалы аутентификации. Роли агентов и приложение не должны получать доступ к копиям. При наличии RLS или других расширений проверьте полноту отдельно. Ошибки доступа должны прерывать дамп. Не включайте выборочную выгрузку строк для обхода ошибки.

Сверено 02.01.2027 по [требованиям pg_dump](https://www.postgresql.org/docs/18/backup-dump.html)
и [описанию прав PostgreSQL 18](https://www.postgresql.org/docs/18/ddl-priv.html).
Уверенность высокая для перечисленных схем. Реальные права и состав базы проверяются на площадке.

## Хранилище и установка

Выберите отдельное закрытое хранилище вне VPS с подтверждённым регионом EU/EEA, например согласованный S3-совместимый endpoint Contabo. Изолируйте бакет от медиа и других репозиториев. Ключу нужны чтение, перечисление, запись, удаление блокировок и, при ротации, удаление объектов только этого репозитория. При компрометации сервера такой ключ может уничтожить резервные копии. Предусмотрите дополнительную независимую защиту, например изолированную неизменяемую реплику. Не назначайте lifecycle, произвольно удаляющий отдельные объекты restic.

В защищённой сессии оператора укажите `RESTIC_REPOSITORY`, `RESTIC_PASSWORD_FILE` и S3-реквизиты согласно [документации restic](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html#s3-compatible-storage). Один раз для нового пустого бакета выполните `restic init --repository-version 2`. Сверьте `id` через `restic cat config`. Вынесите копию пароля и данные восстановления доступа за пределы сервера в защищённое хранилище.

Создайте `/etc/sealife-backup` с владельцем root и режимом `0700`. В нём только для root (`0600`) подготовьте отдельные файлы `password`, `access-id` и `secret-key`. systemd передаёт их службе через [LoadCredential](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#Credentials). Не используйте `/etc/sealife/.env`. В защищённом `/etc/sealife-backup/storage.conf` заполните параметры без секретов.

```ini
RESTIC_REPOSITORY=s3:https://<approved-endpoint>/<dedicated-bucket>
SEALIFE_REPOSITORY_ID=<64 lowercase hex characters>
# AWS_DEFAULT_REGION=<provider-region>
# SEALIFE_RETENTION_DAYS=14
```

Для первого запуска оставьте ротацию выключенной. После рассмотрения политики хранения проверьте выборку командой `restic forget --host sealife-prod --tag m0-t06-postgres --path /sealife.dump --keep-daily 14 --keep-last 2 --dry-run`. Задайте `SEALIFE_RETENTION_DAYS` от 2 до 365. Например, 14 сохраняет последние снимки за 14 дней **с копиями**, плюс два последних снимка. При пропусках календарный срок будет больше. Учитывайте копии в версиях бакета и репликах. Без переменной ротации нет.

После утверждения конфигурации оператор устанавливает проверенные файлы из корня релиза и проводит первую репетицию.

```sh
install -D -o root -g root -m 0644 deploy/postgres_backup.py /usr/local/lib/sealife/postgres_backup.py
install -o root -g root -m 0644 deploy/sealife-pg-backup@.service deploy/sealife-pg-backup.timer /etc/systemd/system/
systemd-analyze verify /etc/systemd/system/sealife-pg-backup@run.service /etc/systemd/system/sealife-pg-backup.timer
systemctl daemon-reload
systemctl start sealife-pg-backup@run.service
journalctl -u sealife-pg-backup@run.service -n 10 --no-pager
```

Подставьте в `snapshot_id` полный ID успешного снимка из журнала. Экземпляр `rehearse-…` повторно скачивает снимок и выполняет изолированное восстановление. Он не подключается к исходной БД и не меняет снимки.

```sh
systemctl start "sealife-pg-backup@rehearse-$snapshot_id.service"
```

Включайте таймер только после успешной репетиции и проверки прав ниже.

```sh
systemctl enable --now sealife-pg-backup.timer
systemctl list-timers sealife-pg-backup.timer
```

Нужен внешний контроль статуса службы и свежести `M0-T06 run verified`. Пример порога оповещения оператору — 26 часов. Отдельно проверяйте записи хранилища. При ошибке сверяйте этап, права, свободное место, блокировки и состояние репозитория. Не выводите дамп, параметры подключения или содержимое секретов в журналы. Успешный запуск после сбоя не восстанавливает пропущенную дату.

## Проверка прав и аварийное восстановление

Автоматический контейнер использует `--no-owner --no-acl`. Эти параметры подходят только для одноразовой проверки. При обычном восстановлении они могут передать функции `SECURITY DEFINER` учётной записи восстановления и вернуть право вызова `PUBLIC`. Учитывайте [правила PostgreSQL](https://www.postgresql.org/docs/18/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY).

1. Подготовьте изолированный узел EU/EEA с совместимыми версиями PostgreSQL и PostGIS, без доступа к рабочей сети, приложению и агентам. Отключите расписания, сверяйте источник дампа и проверяйте SQL перед выполнением. Дамп может содержать исполняемый код. Восстановите согласованные роли, включая отдельных владельцев схем и служебных пользователей, членство и табличные пространства. Не включайте логин прикладных ролей до проверки.
2. На доверенном узле задайте новый путь `$archive_path` на защищённом носителе вне Git. Установите `umask 077`, отключите перезапись через `set -C` и выполните `restic dump "$snapshot_id" /sealife.dump > "$archive_path"`. Передайте файл на изолированный узел по защищённому каналу. Проверьте успешное завершение, список объектов и версию схемы. На отдельном кластере создайте новую пустую БД `restore_check` из `template0` с правильным владельцем. После повторной проверки адреса узла выполните `pg_restore --exit-on-error --single-transaction --dbname=restore_check "$archive_path"` с восстановлением владельцев и прав. Не используйте `--clean`. Восстановите права и настройки самой БД из отдельного учёта.
3. Сверьте количество записей и контрольные отпечатки по известному состоянию, версии, связи, PostGIS, права Payload и медиа. Для [сводки владельцу](agents/owner-digest.md) проверьте владельца `claim` и `confirm`, их `SECURITY DEFINER` и фиксированный `search_path`. У роли сводки есть доступ к агрегатам и двум функциям, отсутствует прямое чтение обращений и журнала доставок. У `sealife_backup` не должно быть права выполнения этих функций. Сверьте резервирования в `owner_digest.deliveries` с историей чата до включения cron. Для `researcher_budget` аналогично сверяйте владельца, исполнителей и затраты до запуска платных задач.
   Для `staff_auth` отдельно сверить отзыв сессий и изменения доступа сотрудников после
   снимка. Не возвращать устаревшие ключи или отозванные сессии. До открытия входа
   проверить требование MFA и выдачу действующих ключей. Восстановление с правами в CI
   проверяет синтетические записи второго фактора, непогашенный резерв расходов и
   чтение сводки мониторинга с отдельной ролью.
4. Учтите запросы на удаление и изменения после даты снимка. Используйте совместимый релиз с `PAYLOAD_MIGRATING=true`, [проверяйте миграции](agents/proposal-review.md#database-rollout) на копии. Запишите ID, время, проверки прав и результат без персональных данных. Переключение приложения и вывод копии из эксплуатации выполняет оператор отдельно.

## Воспроизводимая проверка

[Интеграционный тест](../tests/backup/restore_test.py) использует только отдельные одноразовые контейнеры локального Docker Engine, без опубликованных портов, сети, подключённых директорий и рабочих секретов. Репозиторий restic в тесте размещён в tmpfs. В [CI](../.github/workflows/test.yml) отдельное задание `backup` получает образы по хешам и запускает эту проверку для PR и при обновлении `main`. Для локального запуска образы нужно скачать заранее.

```sh
docker pull postgis/postgis@sha256:ff98c115b17f2291395442fc1f376e20591a3e64f3c10758624532c4f2e2d7a6
docker pull restic/restic@sha256:93999df80d4ac6cb148e82d2ef1fe6a81996f17ff535e772723538211b31555a
python3 -I -B tests/backup/restore_test.py -v
```

Тест охватывает ошибки доступа, отказ на пустой схеме без администратора, искажение скачанного архива, чтение по ID и ротацию с сохранением чужого тега. Второй restore с владельцами и ACL проверяет настоящую миграцию [M3-T05](migrations/M3-T05-owner-digest.sql) на синтетических данных. Доступ к реальному бакету, systemd, peer и запуск на рабочем узле проверяются отдельно.

Технические источники сверены 17 декабря 2026 года. Высокая уверенность в описании утилит по документации [pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/18/app-pgrestore.html), [backup restic](https://restic.readthedocs.io/en/stable/040_backup.html#reading-data-from-stdin), [восстановления](https://restic.readthedocs.io/en/stable/050_restore.html#printing-files-to-stdout), [ротации](https://restic.readthedocs.io/en/stable/060_forget.html) и [таймеров systemd](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html). Доступность сервисов и договорные условия конкретного оператора не подтверждены.

# Tasks

## 1. Агрегаторы логов

- [x] 1.1 `scripts/logs/access-summary.sh`: `--kind nginx|apache`, `--log`, `--minutes|--lines`, лимиты; секции «классы кодов», «топ URL по 5xx», «5xx по минутам», «топ клиентов», «медленные»; проверка: `bash -n` и запуск на тестовом логе в формате nginx даёт заполненные секции
- [x] 1.2 Распознавание формата и отказ с кодом 2 на нераспознанном логе; проверка: лог с JSON-строками → код 2 и объяснение ожидаемого формата
- [x] 1.3 `scripts/logs/slow-requests.sh`: среднее, p95, количество по URL для `$request_time` и `%D`; проверка: `bash -n`, на тестовом логе p95 не меньше среднего
- [x] 1.4 `scripts/logs/error-summary.sh`: нормализация (номера, ID, IP, пути), топ групп, первое/последнее появление; проверка: `bash -n`, на тестовом логе две «одинаковые» ошибки с разными номерами строк дают одну группу
- [x] 1.5 Общий лимит вывода и `--limit` во всех трёх скриптах; проверка: вывод на большом тестовом логе не превышает лимит строк

## 2. Снимки системы

- [x] 2.1 `scripts/system/sys-snapshot.sh`: uptime, free, vmstat, топ процессов по CPU/памяти, `ss -s`, соединения по состояниям, OOM из `journalctl -k`; проверка: `bash -n` и запуск локально даёт все секции
- [x] 2.2 `scripts/system/journal-window.sh`: окно `--minutes`, приоритет warning и выше, группировка по юнитам с количеством; проверка: `bash -n`
- [x] 2.3 `scripts/system/disk-usage.sh`: `df -hT`, `df -i`, топ каталогов по `--path`, крупные файлы, `lsof +L1` при наличии; проверка: `bash -n`, отсутствие `lsof` не ломает вывод

## 3. MySQL

- [x] 3.1 `scripts/mysql/run-sql.sh`: файл опций из `$HOME/.ops-agent.my.cnf`, read-only сессия, `MAX_EXECUTION_TIME`, stdin; проверка: `bash -n`, без файла опций — внятная ошибка и ненулевой код
- [x] 3.2 `health.sql`, `processlist.sql`, `slow-digest.sql`, `table-sizes.sql`; проверка: `grep` не находит изменяющих операторов, у выборок из таблиц есть `LIMIT`
- [x] 3.3 Варианты по версии: `locks.sql` (8.0) и `locks-5.7.sql`, `replication.sql` (8.0.22+) и `replication-5.7.sql`; проверка: каждый файл валиден по `grep`, в плейбуке mysql-health шаги ссылаются на выбор по версии
- [x] 3.4 Поведение при выключенной `performance_schema`; проверка: в `slow-digest.sql` есть комментарий с запасным путём, а плейбук описывает fallback

## 4. Проверки Bitrix

- [x] 4.1 `scripts/bitrix/site-check.sh`: HTTP-коды и тайминги для списка URL, `--timeout`, обработка отсутствия `curl`; проверка: `bash -n`, при отсутствии `curl` скрипт сообщает об этом и выходит с ненулевым кодом
- [x] 4.2 `scripts/bitrix/backup-check.sh`: файлы, размер, возраст, порог `--max-age-hours`; проверка: `bash -n`, без `--dir` просит каталог
- [x] 4.3 `scripts/bitrix/cron-review.sh`: `/etc/cron.d`, `crontab -l` (если доступно), `systemctl list-timers`, отметка недоступных источников; проверка: `bash -n`, недоступный источник не выдаётся за «задач нет»
- [x] 4.4 `bitrix-agents.sql` и `bitrix-mail-queue.sql`: просроченные агенты, неотправленные события, `agents_use_crontab`; проверка: `grep` не находит изменяющих операторов, есть `LIMIT`

## 5. Плейбуки

- [x] 5.1 `playbooks/nginx-5xx.md` и `playbooks/apache-php-load.md` (Apache mod_php: `MaxRequestWorkers`, память дочерних процессов, `%D`); проверка: семь разделов шаблона на месте, команды ссылаются только на существующие скрипты и белый список
- [x] 5.2 `playbooks/mysql-slow-queries.md` и `playbooks/mysql-health.md`; проверка: те же требования, в шагах есть выбор SQL по версии
- [x] 5.3 `playbooks/incident-timeline.md` и `playbooks/disk-audit.md`; проверка: те же требования, в disk-audit лимиты на `du`/`find`
- [x] 5.4 `playbooks/bitrix-availability.md`, `playbooks/bitrix-agents-cron.md`, `playbooks/bitrix-backup.md`; проверка: те же требования, пороги помечены `TODO(user)`
- [x] 5.5 Проверка ссылок: каждый путь к скрипту из плейбуков существует; проверка: скрипт сверки выдаёт пустой список отсутствующих файлов

## 6. Реестр и правила под mod_php

- [x] 6.1 Обновить `servers/inventory.md`: поля Apache/mod_php, PHP error-лог, URL сайта, каталог бэкапов, источник cron, префикс таблиц; проверка: полей PHP-FPM больше нет, `grep -c 'TODO(user)'` > 0
- [x] 6.2 Обновить `AGENTS.md`: список сценариев (9) и запрет запускать код приложения; проверка: `wc -l` ≤ 120, сценарии совпадают с плейбуками
- [x] 6.3 Обновить `templates/report.md` и `README.md`: список сценариев, состав каталога, оговорка про mod_php; проверка: `grep -c '^## '` в шаблоне = 6, README не ссылается на несуществующие файлы

## 7. Проверки

- [x] 7.1 `bash -n` для всех `.sh` через Git Bash; проверка: 0 ошибок, `shellcheck` отсутствует и это зафиксировано
- [x] 7.2 `grep` по запрещённым SQL-операторам и по секретам в каталоге; проверка: пусто
- [x] 7.3 `openspec validate add-analysis-playbooks --strict`; проверка: без ошибок и предупреждений

## Workflow follow-up

- Проверка на реальном сервере — только после явного разрешения пользователя.
- Архивация change — после ревью артефактов.

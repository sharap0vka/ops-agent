# Реестр серверов

Единственный источник сведений о площадке. Пути, SSH-параметры и версии берутся отсюда и передаются в скрипты явно — в скриптах ничего не угадывается.

## Правила

- Для каждого сервера одинаковый набор полей.
- Неизвестное значение пишется как `TODO(user): ...`. Не заполняй догадками.
- Секретов здесь нет: только место, где живёт ключ (`ssh-agent` или путь на рабочей машине).
- Роли: `web`, `db`, `master`, `slave`, `tools`; несколько — через запятую.

## Шаблон записи

### <имя сервера>

- Имя (hostname/FQDN):
- Роли:
- ОС:
- SSH: пользователь / порт / где живёт ключ
- URL сайта:
- nginx access log:
- nginx error log:
- nginx log_format (есть ли `$request_time`, `$upstream_response_time`):
- PHP: работает как Apache mod_php (да / нет):
- Apache access log:
- Apache error log:
- Apache LogFormat (есть ли `%D` или `%T` — время обработки):
- PHP error log:
- MySQL slow log (путь или «определять через `SHOW VARIABLES LIKE 'slow_query_log_file'`»):
- MySQL/Percona версия:
- `performance_schema`:
- Файл опций клиента MySQL (`$HOME/.ops-agent.my.cnf`, права 600):
- Каталог резервных копий:
- Источник cron (пользователь / файлы):
- Префикс таблиц Bitrix (обычно `b_`):
- Примечания:

## Пример записи (заменить реальными данными)

### example-web01

- Имя (hostname/FQDN): `TODO(user): FQDN сервера`
- Роли: `TODO(user): web, db`
- ОС: `TODO(user): CentOS 9 / BitrixVM`
- SSH: `TODO(user): пользователь / 22 / ssh-agent`
- URL сайта: `TODO(user): https://example.ru/`
- nginx access log: `TODO(user): путь к access-логу`
- nginx error log: `TODO(user): путь к error-логу`
- nginx log_format (есть ли `$request_time`, `$upstream_response_time`): `TODO(user): вывод директивы log_format`
- PHP: работает как Apache mod_php (да / нет): `TODO(user): да`
- Apache access log: `TODO(user): путь к access-логу Apache`
- Apache error log: `TODO(user): путь к error-логу Apache (сюда же пишет PHP)`
- Apache LogFormat (есть ли `%D` или `%T` — время обработки): `TODO(user): вывод директивы LogFormat`
- PHP error log: `TODO(user): путь, если PHP пишет отдельно`
- MySQL slow log (путь или «определять через `SHOW VARIABLES LIKE 'slow_query_log_file'`»): `TODO(user): путь`
- MySQL/Percona версия: `TODO(user): 5.7 / 8.0`
- `performance_schema`: `TODO(user): ON / OFF`
- Файл опций клиента MySQL (`$HOME/.ops-agent.my.cnf`, права 600): `TODO(user): создан / будет создан`
- Каталог резервных копий: `TODO(user): путь`
- Источник cron (пользователь / файлы): `TODO(user): bitrix / /etc/cron.d`
- Префикс таблиц Bitrix (обычно `b_`): `TODO(user): b_`
- Примечания: `TODO(user): например «пара master/slave с сервером X»`

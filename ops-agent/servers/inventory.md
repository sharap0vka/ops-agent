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
- nginx access log:
- nginx error log:
- nginx log_format (есть ли `$request_time`, `$upstream_response_time`):
- Apache access log:
- Apache error log:
- PHP-FPM error log:
- PHP-FPM slow log:
- MySQL slow log (путь или «определять через `SHOW VARIABLES LIKE 'slow_query_log_file'`»):
- MySQL/Percona версия:
- `performance_schema`:
- Файл опций клиента MySQL (`$HOME/.ops-agent.my.cnf`, права 600):
- Примечания:

## Пример записи (заменить реальными данными)

### example-web01

- Имя (hostname/FQDN): `TODO(user): FQDN сервера`
- Роли: `TODO(user): web, db`
- ОС: `TODO(user): CentOS 9 / BitrixVM`
- SSH: `TODO(user): пользователь / 22 / ssh-agent`
- nginx access log: `TODO(user): путь к access-логу`
- nginx error log: `TODO(user): путь к error-логу`
- nginx log_format (есть ли `$request_time`, `$upstream_response_time`): `TODO(user): вывод директивы log_format`
- Apache access log: `TODO(user): путь или «нет Apache»`
- Apache error log: `TODO(user): путь или «нет Apache»`
- PHP-FPM error log: `TODO(user): путь`
- PHP-FPM slow log: `TODO(user): путь или «slowlog выключен»`
- MySQL slow log (путь или «определять через `SHOW VARIABLES LIKE 'slow_query_log_file'`»): `TODO(user): путь`
- MySQL/Percona версия: `TODO(user): 5.7 / 8.0`
- `performance_schema`: `TODO(user): ON / OFF`
- Файл опций клиента MySQL (`$HOME/.ops-agent.my.cnf`, права 600): `TODO(user): создан / будет создан`
- Примечания: `TODO(user): например «пара master/slave с сервером X»`

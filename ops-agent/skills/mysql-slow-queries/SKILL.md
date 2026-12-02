---
name: mysql-slow-queries
description: Разбор медленных запросов MySQL/Percona. Когда сайт тормозит, высокий Threads_running, растёт Slow_queries.
---

# mysql-slow-queries

## Цель и когда применять

Найти запросы, которые съедают время сервера, и объяснить, почему они медленные: нет индекса, лишние строки, блокировки.

## Пороги (TODO(user): подтвердить)

- `avg_ms` **> 500 мс** — кандидат на разбор.
- `examined_per_sent` **> 100** — подозрение на отсутствие индекса.
- `no_index = 1` у частого запроса — явный кандидат.

## Входные параметры

- Сервер из `servers/inventory.yaml` (роль `db`, `master` или `slave`).
- Включена ли `performance_schema` — из реестра или шаг 1.

## Шаги

1. `scripts/mysql/run-sql.sh health.sql`
2. Если `performance_schema = ON`: `scripts/mysql/run-sql.sh slow-digest.sql`
3. Если `OFF`: проверить `mysqldumpslow`/`pt-query-digest` через `command -v`; разобрать slow-лог (путь из реестра или `SHOW VARIABLES LIKE 'slow_query_log_file'`); без утилит — `insufficient-data`.
4. `scripts/mysql/run-sql.sh processlist.sql` и `table-sizes.sql`
5. `EXPLAIN` — только конкретный `SELECT`, только после согласования, только с `LIMIT`. `EXPLAIN ANALYZE` запрещён.

## Что считать аномалией

- Топ по `SUM_TIMER_WAIT` при малом числе вызовов.
- Высокое `examined_per_sent`.
- `no_index > 0`.
- Одни digest в топе и по среднему, и по сумме.

## Интерпретация и гипотезы

- Высокое `examined_per_sent` + `no_index` → нет индекса; `EXPLAIN` по согласованию.
- Тяжёлый запрос из модуля Bitrix → искать компонент, не ядро.
- Много коротких запросов в сумме → N+1.
- `Slow_queries` растёт, PS пуста → slow-лог; если его нет — ограничение отчёта.

## Формат отчёта

`reports/YYYY-MM-DD_<server>_mysql-slow-queries.md`. В доказательствах — digest, не полные SQL с данными.

## Запреты и ограничения

- Только `SELECT`/`SHOW`/`EXPLAIN`.
- Не создавать индексы, не менять конфиг, не `OPTIMIZE`/`ANALYZE TABLE`.
- Пароль и файл опций не копировать в отчёт.

---
name: mysql-health
description: Состояние MySQL/Percona — соединения, буферный пул, блокировки, репликация. Когда сайт тормозит «похоже на БД».
---

# mysql-health

## Цель и когда применять

Понять, здоров ли сервер БД: соединения, буферный пул, блокировки, отставание реплики.

## Пороги (TODO(user): подтвердить)

- `Threads_running` **> 20** или устойчиво **> 10**.
- `Max_used_connections` **> 70%** от `max_connections`.
- Hit ratio буферного пула **< 99%**.
- Задержка репликации **> 60 с**.

## Входные параметры

- Сервер из `servers/inventory.yaml` (роль `db`, `master` или `slave`).
- Версия MySQL/Percona — из реестра; если пусто, шаг 1.

## Шаги

1. `scripts/mysql/run-sql.sh health.sql`
2. Ветка по `version`: 5.7 → `locks-5.7.sql`, `replication-5.7.sql`; 8.0 младше 22 → `locks.sql`, `replication-5.7.sql`; 8.0.22+ → `locks.sql`, `replication.sql`.
3. `scripts/mysql/run-sql.sh processlist.sql`
4. `scripts/mysql/run-sql.sh locks.sql` (или `locks-5.7.sql`)
5. Репликация — только если сервер в паре.
6. `scripts/mysql/run-sql.sh table-sizes.sql`
7. `scripts/system/sys-snapshot.sh`

## Что считать аномалией

- Высокий `Threads_running` при низком числе соединений.
- Растёт `Aborted_connects`.
- Растёт `Innodb_row_lock_waits`.
- Много `Created_tmp_disk_tables`.
- Растущий `Seconds_Behind_*`.
- Маленький аптайм — недавно перезапускали.

## Интерпретация и гипотезы

- Кончаются соединения → не закрываемые соединения в приложении (`processlist.sql`).
- Низкий hit ratio → данных больше памяти; `table-sizes.sql`.
- Блокировки при `Threads_running` 1–2 → конфликт двух транзакций.
- Высокий `Threads_running` плюс медленные запросы → скилл `mysql-slow-queries`.

## Формат отчёта

`reports/YYYY-MM-DD_<server>_mysql-health.md`. Факты — со ссылкой на SQL-файл.

## Запреты и ограничения

- Никаких `KILL`. Не менять `max_connections`, `innodb_buffer_pool_size`. Не `FLUSH`/`OPTIMIZE`/`ANALYZE TABLE`. Не тянуть `SHOW ENGINE INNODB STATUS` целиком.

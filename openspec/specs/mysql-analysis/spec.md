# mysql-analysis Specification

## Purpose

Задаёт read-only доступ к MySQL: единая обёртка запуска, SQL-файлы со строгим ограничением выборок, ветвление по версии сервера и честное поведение, когда метрики недоступны.

## Requirements

### Requirement: Запуск SQL идёт через файл опций клиента

`scripts/mysql/run-sql.sh` SHALL вызывать `mysql` с `--defaults-extra-file` из `$HOME/.ops-agent.my.cnf`, сессией только на чтение и `MAX_EXECUTION_TIME`, передавая SQL-файл через stdin.

#### Scenario: Обычный запуск

- **WHEN** агент запускает `run-sql.sh health.sql`
- **THEN** запрос выполняется под read-only пользователем, сессия помечена как read-only, а результат печатается в табличном виде

#### Scenario: Нет файла опций

- **WHEN** файла `$HOME/.ops-agent.my.cnf` нет или он не читается
- **THEN** скрипт сообщает об этом и завершается с ненулевым кодом, не вызывая `mysql`

### Requirement: SQL содержит только чтение и ограниченные выборки

Каждый SQL-файл SHALL содержать только `SELECT`, `SHOW` и `EXPLAIN` и MUST ограничивать выборки `LIMIT` там, где читаются таблицы.

#### Scenario: Проверка на изменяющие операторы

- **WHEN** выполняется проверка каталога на запрещённые SQL-операторы
- **THEN** в файлах `scripts/mysql/*.sql` нет `UPDATE`, `DELETE`, `INSERT`, `DROP`, `ALTER`, `TRUNCATE`, `GRANT` и `EXPLAIN ANALYZE`

### Requirement: Версия сервера определяет запрос

Для блокировок и репликации SHALL существовать варианты SQL под 5.7 и 8.0, а выбор варианта MUST опираться на определённую версию, а не на догадку.

#### Scenario: Percona 5.7

- **WHEN** версия сервера 5.7
- **THEN** используются `information_schema.innodb_lock_waits` и `SHOW SLAVE STATUS`

#### Scenario: MySQL 8.0.22 и новее

- **WHEN** версия 8.0.22 или новее
- **THEN** используются `performance_schema.data_lock_waits` и `SHOW REPLICA STATUS`

### Requirement: Отсутствие performance_schema не ломает анализ

Если `performance_schema` выключена, сценарий медленных запросов SHALL переходить на slow-лог и MUST явно сообщать об ограничении, если разбор невозможен.

#### Scenario: performance_schema выключена

- **WHEN** `SHOW VARIABLES LIKE 'performance_schema'` возвращает `OFF`
- **THEN** скрипт сообщает об этом, пробует `mysqldumpslow` или `pt-query-digest`, а при их отсутствии пишет, что данных недостаточно

### Requirement: Обёртка не меняет состояние сервера

`run-sql.sh` MUST NOT создавать файлы на сервере и MUST NOT выполнять команды вне переданного SQL-файла.

#### Scenario: Проверка обёртки

- **WHEN** скрипт запускается повторно
- **THEN** на сервере не появляется новых файлов и каталогов

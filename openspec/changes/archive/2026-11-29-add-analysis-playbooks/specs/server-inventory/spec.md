# Spec Delta

## MODIFIED Requirements

### Requirement: Реестр содержит одинаковый набор полей для каждого сервера

`servers/inventory.md` SHALL содержать для каждого сервера одни и те же поля: имя (hostname/FQDN), роли, ОС, SSH-пользователя, порт и указание, где живёт ключ, URL сайта, пути access/error-логов nginx и Apache, подтверждение, что PHP работает как Apache mod_php, путь PHP error-лога, путь slow-лога MySQL, поля времени в логах, версию MySQL/Percona, включённость `performance_schema`, путь к файлу опций клиента MySQL, каталог резервных копий, источник cron, префикс таблиц Bitrix и примечания.

#### Scenario: Добавление сервера в реестр

- **WHEN** пользователь добавляет новый сервер
- **THEN** в записи заполнены все перечисленные поля либо стоит `TODO(user)` в тех, которые ещё неизвестны

#### Scenario: Одинаковый путь к slow-логу MySQL

- **WHEN** путь slow-лога MySQL неизвестен
- **THEN** в поле указано правило «определять через `SHOW VARIABLES LIKE 'slow_query_log_file'`», а не придуманный путь

#### Scenario: Сервер без PHP-FPM

- **WHEN** PHP на сервере работает как модуль Apache
- **THEN** в записи нет полей slow-лога PHP-FPM, а вместо них указан путь PHP error-лога и подтверждение mod_php

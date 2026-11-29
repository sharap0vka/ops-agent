# Spec Delta

## MODIFIED Requirements

### Requirement: Отчёт сохраняется под предсказуемым именем

Отчёт SHALL сохраняться в `reports/` с именем `YYYY-MM-DD_<server>_<scenario>.md`, где `<scenario>` — один из `nginx-5xx`, `apache-php-load`, `mysql-slow-queries`, `mysql-health`, `incident-timeline`, `disk-audit`, `bitrix-availability`, `bitrix-agents-cron`, `bitrix-backup`.

#### Scenario: Первый отчёт за день

- **WHEN** агент сохраняет отчёт за 2026-11-29 по серверу `web01` и сценарию `nginx-5xx`
- **THEN** файл называется `2026-11-29_web01_nginx-5xx.md`

#### Scenario: Сценарий вне списка

- **WHEN** сценарий не входит в фиксированный список
- **THEN** агент не сохраняет отчёт под произвольным именем, а сообщает о неизвестном сценарии

#### Scenario: Отчёт по проверке Bitrix

- **WHEN** выполняется плейбук `bitrix-agents-cron`
- **THEN** отчёт сохраняется как `YYYY-MM-DD_<server>_bitrix-agents-cron.md`

# Spec Delta

## ADDED Requirements

### Requirement: Плейбук ссылается на YAML-реестр
Каждый плейбук SHALL ссылаться на актуальный файл `servers/inventory.yaml` при указании источника параметров сервера и MUST NOT ссылаться на `servers/inventory.md`.

#### Scenario: Проверка ссылок на реестр
- **WHEN** плейбук требует имя сервера или путь лога из реестра
- **THEN** он ссылается на `servers/inventory.yaml`

#### Scenario: Устаревшая ссылка
- **WHEN** в плейбуке встречается `servers/inventory.md`
- **THEN** локальная проверка каталога показывает ошибку с файлом и строкой

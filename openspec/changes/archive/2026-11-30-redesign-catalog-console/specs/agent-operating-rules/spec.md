# Spec Delta

## ADDED Requirements

### Requirement: Агент использует YAML-реестр
Агент SHALL брать сведения о серверах из `servers/inventory.yaml` и MUST NOT требовать `servers/inventory.md`. Отсутствие сервера в YAML MUST приводить к отказу от работы с ним.

#### Scenario: Сервер есть в YAML
- **WHEN** пользователь просит выполнить плейбук для сервера, запись которого есть в `servers/inventory.yaml`
- **THEN** агент использует параметры этой записи и продолжает по плейбуку

#### Scenario: Сервер есть только в старом Markdown
- **WHEN** сервер остался только в `servers/inventory.md`, а в YAML его нет
- **THEN** агент сообщает, что сервер не найден в реестре, и предлагает перенести запись в YAML

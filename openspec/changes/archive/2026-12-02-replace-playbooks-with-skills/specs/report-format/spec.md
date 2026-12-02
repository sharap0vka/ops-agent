# Spec Delta

## MODIFIED Requirements

### Requirement: Отчёт начинается с frontmatter

Отчёт SHALL начинаться с YAML-frontmatter, содержащего `date`, `server`, `scenario`, `period`, `status` и `tags` со значением `[ops-report]`.

#### Scenario: Новый отчёт по сценарию

- **WHEN** агент создаёт отчёт по скиллу `nginx-5xx`
- **THEN** frontmatter содержит дату, имя сервера, `scenario: nginx-5xx`, период и тег `ops-report`

#### Scenario: Статус из допустимого набора

- **WHEN** агент заполняет `status`
- **THEN** значение одно из `ok`, `warning`, `critical`, `insufficient-data`

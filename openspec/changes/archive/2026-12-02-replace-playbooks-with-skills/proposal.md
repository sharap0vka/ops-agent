# Proposal

## Why

Плейбуки задают длинный жёсткий сценарий, а маленькая локальная модель в DSH плохо его держит в контексте. Настольная консоль на Tauri больше не нужна: реестр и так YAML. Каталог должен быть короче: один `AGENTS.md`, скилл на задачу и опциональные субагенты, если харнесс их умеет.

## What Changes

- **BREAKING**: папка `playbooks/` удаляется. Девять сценариев переезжают в `skills/<id>/SKILL.md` с frontmatter `name`/`description`.
- В `ops-agent/agents/` появляются четыре роли (`web`, `mysql`, `bitrix`, `system`). Если субагентов нет, главный агент читает скилл сам.
- `RULES.md` сливается в единственный `ops-agent/AGENTS.md`.
- Удаляется вся `tools/inventory-gui/` (включая Rust/Tauri). На рабочую машину копируется только `ops-agent/`.
- Реестр `servers/inventory.yaml` правится вручную.

Не входит: новые сценарии анализа, переписывание скриптов, новая консоль YAML.

## Capabilities

### New Capabilities

- `analysis-skills`: форма и состав скиллов вместо плейбуков.
- `analysis-agents`: четыре субагента и fallback без спавна.

### Modified Capabilities

- `agent-operating-rules`: следовать скиллу; один `AGENTS.md`; без `RULES.md`.
- `report-format`, `report-delivery`, `repository-hygiene`, `server-inventory`: «плейбук» → «скилл».

### Removed Capabilities

- `analysis-playbooks`: плейбуки больше не поставляются.
- `inventory-gui`: консоль удалена.
- `host-reachability`: проверка FQDN жила только в Tauri.

## Impact

- Продукт: `ops-agent/AGENTS.md`, `skills/`, `agents/`, `README.md`; удаляются `playbooks/`, `RULES.md`.
- Репозиторий: нет `tools/`; корневые `AGENTS.md`, `README.md`, `docs/dev-notes.md`.
- Скрипты, шаблон отчёта и YAML-реестр по смыслу не меняются.

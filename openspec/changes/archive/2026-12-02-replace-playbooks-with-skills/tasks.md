# Tasks

## 1. Правила и скиллы

- [x] 1.1 Слить `RULES.md` в `ops-agent/AGENTS.md`: роль, запреты, белый список, маршрутизация скилл/субагент, доказательность, отчёт.
- [x] 1.2 Создать 9 `skills/<id>/SKILL.md` из плейбуков без новых порогов; ссылки на другие сценарии — имена скиллов.
- [x] 1.3 Создать `agents/web.md`, `mysql.md`, `bitrix.md`, `system.md`.
- [x] 1.4 Удалить `ops-agent/playbooks/` и `ops-agent/RULES.md`.
- [x] 1.5 Обновить `ops-agent/README.md`.

## 2. Консоль и репозиторий

- [x] 2.1 Удалить `tools/` целиком.
- [x] 2.2 Обновить корневые `AGENTS.md`, `README.md`, `docs/dev-notes.md`; пометка в `docs/ops-agent-spec.md`.

## 3. Приёмка

- [x] 3.1 `bash -n` для `ops-agent/scripts/**/*.sh`.
- [x] 3.2 `openspec validate replace-playbooks-with-skills --strict` и `openspec validate --all --strict`.

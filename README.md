# ops-agent — репозиторий разработки

Здесь разрабатывается каталог `ops-agent`: набор правил, скриптов и скиллов для read-only анализа Linux-серверов (BitrixVM: nginx, Apache mod_php, MySQL/Percona) с отчётом в Obsidian.

**Что переносится на рабочую машину:** только папка `ops-agent/`. Всё остальное — среда разработки.

## Состав

| Путь | Что это |
|---|---|
| `ops-agent/` | продукт: `AGENTS.md`, шаблон реестра `servers/inventory.example.yaml` (локальный `servers/inventory.yaml` в git не попадает), шаблон отчёта, скрипты, скиллы, субагенты |
| `docs/ops-agent-spec.md` | исходное задание |
| `docs/dev-notes.md` | карта репозитория, состояние, отложенные решения |
| `openspec/` | спецификации и планируемые изменения |

## Проверки перед коммитом

```powershell
# синтаксис bash-скриптов
& "C:\Program Files\Git\bin\bash.exe" -c 'for f in $(find ops-agent/scripts -name "*.sh"); do bash -n "$f" || echo "FAIL $f"; done'

# спецификации
cmd /c "openspec validate --all --strict"
```

Реестр серверов правится вручную: копия `ops-agent/servers/inventory.example.yaml` → `inventory.yaml`.

## Правила разработки

Читать [AGENTS.md](AGENTS.md): роли «разработчик / аналитик», запреты, обязательный процесс через OpenSpec.

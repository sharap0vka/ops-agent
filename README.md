# ops-agent — репозиторий разработки

Здесь разрабатывается каталог `ops-agent`: набор правил, скриптов и плейбуков для read-only анализа Linux-серверов (BitrixVM: nginx, Apache mod_php, MySQL/Percona) с отчётом в Obsidian.

**Что переносится на рабочую машину:** только папка `ops-agent/` и собранный GUI `tools/inventory-gui/dist/OpsAgentInventory-win32-x64/`. Всё остальное — среда разработки.

## Состав

| Путь | Что это |
|---|---|
| `ops-agent/` | продукт: `AGENTS.md`, реестр серверов, шаблон отчёта, скрипты, плейбуки |
| `tools/inventory-gui/` | Electron-приложение для ведения реестра серверов |
| `docs/ops-agent-spec.md` | исходное задание |
| `docs/dev-notes.md` | карта репозитория, состояние, отложенные решения |
| `openspec/` | спецификации и планируемые изменения |

## Проверки перед коммитом

```powershell
# синтаксис bash-скриптов
& "C:\Program Files\Git\bin\bash.exe" -c 'for f in $(find ops-agent/scripts -name "*.sh"); do bash -n "$f" || echo "FAIL $f"; done'

# тесты GUI
cd tools\inventory-gui; node --test

# спецификации
cmd /c "openspec validate --all --strict"
```

## GUI-редактор реестра

```powershell
cd tools\inventory-gui
npm install
npm start            # Electron-версия из исходников
npm run build:web    # один HTML-файл: dist-web/ops-agent-inventory.html
npm run dist         # портативная папка с .exe
```

Для рабочей машины надёжнее веб-версия: `dist-web/ops-agent-inventory.html` открывается двойным щелчком в Chrome/Edge, ничего не устанавливает. Подробности — в [tools/inventory-gui/README.md](tools/inventory-gui/README.md).

## Правила разработки

Читать [AGENTS.md](AGENTS.md): роли «разработчик / аналитик», запреты, обязательный процесс через OpenSpec.

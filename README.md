# ops-agent — репозиторий разработки

Здесь разрабатывается каталог `ops-agent`: набор правил, скриптов и плейбуков для read-only анализа Linux-серверов (BitrixVM: nginx, Apache mod_php, MySQL/Percona) с отчётом в Obsidian.

**Что переносится на рабочую машину:** только папка `ops-agent/` и собранный GUI `tools/inventory-gui/dist/OpsAgentInventory.exe`. Всё остальное — среда разработки.

## Состав

| Путь | Что это |
|---|---|
| `ops-agent/` | продукт: `RULES.md`, шаблон реестра `servers/inventory.example.yaml` (локальный `servers/inventory.yaml` в git не попадает), шаблон отчёта, скрипты, плейбуки |
| `tools/inventory-gui/` | Tauri-консоль каталога: серверы, плейбуки, шаблоны, инструкции, проверки, история |
| `docs/ops-agent-spec.md` | исходное задание |
| `docs/dev-notes.md` | карта репозитория, состояние, отложенные решения |
| `openspec/` | спецификации и планируемые изменения |

## Проверки перед коммитом

```powershell
# синтаксис bash-скриптов
& "C:\Program Files\Git\bin\bash.exe" -c 'for f in $(find ops-agent/scripts -name "*.sh"); do bash -n "$f" || echo "FAIL $f"; done'

# тесты GUI (в песочнице без дочерних процессов)
cd tools\inventory-gui; node --test --test-isolation=none
cargo test --manifest-path src-tauri\Cargo.toml

# спецификации
cmd /c "openspec validate --all --strict"
```

## GUI-консоль каталога

```powershell
cd tools\inventory-gui
npm run build:web    # dist-web/ops-agent-inventory.html
npm run build:app    # dist/OpsAgentInventory.exe
```

Для рабочей машины основной вариант — `dist/OpsAgentInventory.exe`: один файл, без установки Node.js и Electron. Нужен Microsoft Edge WebView2 Runtime. Веб-версия `dist-web/ops-agent-inventory.html` открывается в Chrome/Edge и работает без установки, но не хранит резервные копии и последний каталог. Подробности — в [tools/inventory-gui/README.md](tools/inventory-gui/README.md).

## Правила разработки

Читать [AGENTS.md](AGENTS.md): роли «разработчик / аналитик», запреты, обязательный процесс через OpenSpec.

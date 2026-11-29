# Proposal

## Why

Собранный `OpsAgentInventory.exe` не запускается на машинах, где процессу запрещена запись в `%APPDATA%` / `%LOCALAPPDATA%` (жёсткая политика, EDR, запуск из песочницы): Tauri при создании окна сам создаёт каталог WebView2 в `%LOCALAPPDATA%\ru.ops-agent.inventory`, получает `Access denied` и аварийно завершается с `0xc0000409` ещё до появления окна и записи журнала. Пользователь видит только «не запускается».

## What Changes

- Каталог данных выбирается с запасными вариантами: `%APPDATA%\ops-agent-inventory` → `<папка exe>\ops-agent-inventory-data` → `%LOCALAPPDATA%\ops-agent-inventory` → `%TEMP%\ops-agent-inventory`. Первый каталог, в который реально прошла пробная запись, становится рабочим.
- Окно создаётся вручную с явным каталогом WebView2 `<каталог данных>\webview2`; если окно не создалось, приложение пишет причину в журнал и показывает диалог вместо молчаливого падения.
- `config.json` и `startup.log` живут в выбранном каталоге данных; на обычной машине это по-прежнему `%APPDATA%\ops-agent-inventory`.
- **BREAKING** для сценария «AppData недоступен»: данные окажутся рядом с exe, а не в профиле.

## Capabilities

### New Capabilities

Нет.

### Modified Capabilities

- `inventory-gui`: пути конфига и журнала становятся «каталог данных приложения с запасным переносимым вариантом»; добавляется требование запускаться при недоступном AppData.

## Impact

- `tools/inventory-gui/src-tauri/src/config.rs`: выбор каталога данных и проверка записи.
- `tools/inventory-gui/src-tauri/src/main.rs`: ручное создание окна с `data_directory`, диалог при ошибке.
- `tools/inventory-gui/src-tauri/tauri.conf.json`: окна больше не создаются из конфига.
- `tools/inventory-gui/README.md`: где лежат данные в переносимом режиме.

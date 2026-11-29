# Proposal

## Why

Настольный редактор реестра собран на Electron: папка `tools/inventory-gui/dist/` занимает 220 МБ, `node_modules` — 249 МБ, а на целевом рабочем ноутбуке Electron-окно не поднимается (журнал `startup.log` фиксирует падение до создания окна, см. `tools/inventory-gui/README.md`). Нужно то же приложение, но собранное в один компактный `.exe`, без Node.js и Electron в рантайме.

## What Changes

- Настольная версия переписывается на Tauri 2: нативное окно и работа с файлами — на Rust, системный WebView2 уже установлен на Windows 10/11.
- Интерфейс и правила разбора/валидации переиспользуются: та же вёрстка и те же JS-модули, что и в веб-версии; в `web/app.js` добавляется нативный адаптер, который выбирается в рантайме. Один и тот же HTML остаётся рабочим в браузере.
- Rust-слой: диалог выбора файла, чтение, запись с проверкой SHA-256, резервные копии `inventory.md.bak-<время>` (5 последних), атомарная замена, конфиг `%APPDATA%\ops-agent-inventory\config.json`, журнал `startup.log`.
- Сборка: `npm run build:web` → `cargo build --release` → `dist/OpsAgentInventory.exe`. Electron, `electron-packager`, `main.js` и `preload.js` удаляются.
- **BREAKING**: портативная папка `dist/OpsAgentInventory-win32-x64/` больше не собирается; её заменяет один `.exe`. Веб-сборка `dist-web/ops-agent-inventory.html` сохраняется.
- **Не входит:** установщик, кодовая подпись, автообновление, тёмная тема, SSH-проверки, встраивание WebView2 Runtime в поставку.

## Capabilities

### New Capabilities

Нет.

### Modified Capabilities

- `inventory-gui`: меняются требования к поставке и нативному слою — один переносимый `.exe` с системным WebView2 вместо папки Electron, узкий набор нативных команд вместо preload-API, диагностический журнал запуска.

## Impact

- `tools/inventory-gui/package.json`: убираются `electron` и `@electron/packager`, добавляются скрипты сборки web-версии и `.exe`.
- Удаляются `tools/inventory-gui/main.js`, `preload.js`; добавляется `tools/inventory-gui/src-tauri/` (Cargo-проект, Rust-модули, тесты).
- `tools/inventory-gui/web/app.js`, `web/template.html`, `build-web.js`: нативный адаптер и CSP для IPC; веб-поведение не меняется.
- `tools/inventory-gui/README.md`, `AGENTS.md` (раздел о переносимых файлах), `docs/dev-notes.md`: новый артефакт `dist/OpsAgentInventory.exe`, требования к WebView2, порядок сборки.
- Формат `ops-agent/servers/inventory.md`, скрипты каталога и `run-remote.ps1` не меняются.

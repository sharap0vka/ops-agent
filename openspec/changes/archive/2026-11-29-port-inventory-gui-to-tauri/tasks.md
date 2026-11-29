# Tasks

## 1. Сборка фронтенда и нативный адаптер

- [x] 1.1 `build-web.js`: собирать из одного шаблона `dist-web/ops-agent-inventory.html` (для браузера, с мета-CSP) и `dist-web/index.html` (для Tauri, без мета-CSP) — проверить: обе сборки дают файлы, мета-CSP есть только в браузерной версии.
- [x] 1.2 `web/native.js` с фабрикой `createNative(invoke)` и автоподключением при `window.__TAURI__`; правки `web/app.js`: выбор бэкенда, `init`/`pickFile`/`readInventory`/`writeInventory`/`setConfig`, нативное сохранение с бэкапом, обработка `CONFLICT`, восстановление `lastPath` — проверить: `npm run build:web` открывается в Edge и сохраняет через File System Access API как раньше.
- [x] 1.3 `test/native.test.js`: фабрика вызывает нужные команды и различает `CONFLICT`/успех на фейковом `invoke` — проверить: `npm test` зелёный.

## 2. Rust-бэкенд

- [x] 2.1 Каркас `src-tauri/` (`Cargo.toml`, `build.rs`, `tauri.conf.json`, capability, иконки), окно 1180×820 с текущим интерфейсом — проверить: `cargo build --release` собирает exe, окно открывает `dist-web/index.html`.
- [x] 2.2 Модуль `save`: SHA-256, проверка `expectedHash`/`force`, бэкап `inventory.md.bak-<время>`, хранение 5 последних, атомарная замена — проверить: `cargo test` покрывает конфликт, бэкап, prune и отсутствие временных файлов.
- [x] 2.3 Конфиг `config.json` (merge, `lastPath`) и журнал `startup.log` (этапы запуска, ротация 256 КБ, ошибки записи не мешают) — проверить: `cargo test` зелёный, после запуска exe журнал появляется в `%APPDATA%\ops-agent-inventory`.
- [x] 2.4 Команды `init_config`, `pick_file`, `read_inventory`, `write_inventory`, `set_config`, `get_config` и предстартовая проверка WebView2 — проверить: exe читает реальный `inventory.md`, сохраняет правку с `.bak-`; проверка версии WebView2 возвращает установленную версию.

## 3. Упаковка и удаление Electron

- [x] 3.1 `package.json`: скрипты `build:web`, `build:app`, `test`, удалить `electron` и `@electron/packager`; удалить `main.js`, `preload.js`, `renderer/`, `src/save.js`, `test/save.test.js`, перенести `styles.css` в `web/` — проверить: `npm install`, `npm test`, `npm run build:app` проходят, `dist/OpsAgentInventory.exe` существует.
- [x] 3.2 `.gitignore` (`src-tauri/target/`, `dist/`), README (сборка, WebView2, размер, диагностика, антивирус), `AGENTS.md` §6 и `docs/dev-notes.md` — проверить: команды из README выполняются дословно, пути совпадают с фактическими.

## 4. Интеграционная проверка

- [x] 4.1 Смоук на копии реального `inventory.md`: открыть, изменить поле, добавить сервер, бэкап и prune до 5, конфликт при внешней правке, перезапуск восстанавливает `lastPath`, diff только в секции `## Серверы` — проверить: все сценарии пройдены, текст вне секции не изменился.
- [x] 4.2 Замерить размер exe и время до окна, записать в README; `dumpbin /dependents` не показывает Node/Electron — проверить: размер ≤ 10 МБ, зависимостей от Node/Electron нет.
- [x] 4.3 `openspec validate port-inventory-gui-to-tauri --strict` — проверить: без ошибок и предупреждений.

## Workflow follow-up

- Архивация change — после ревью артефактов и проверок.
- Отложено: установщик, кодовая подпись, автообновление, встраивание WebView2 Runtime.

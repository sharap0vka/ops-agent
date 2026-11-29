# Tasks

## 1. Каталог данных

- [x] 1.1 `config.rs`: `resolve_data_dir` с кандидатами `%APPDATA%` → папка exe → `%LOCALAPPDATA%` → `%TEMP%`, проверка пробной записью, `OnceLock`; тесты на выбор и `is_writable` — проверить: `cargo test` зелёный, при недоступном `%APPDATA%` выбирается папка exe.
- [x] 1.2 `main.rs` + `tauri.conf.json`: окно создаётся вручную с `data_directory(config::webview_dir())`; ошибка создания окна пишется в журнал и показывается диалогом — проверить: `cargo build --release`, запуск при запрещённой записи в профиль открывает окно, `startup.log` появляется в `ops-agent-inventory-data`.

## 2. Документация и проверки

- [x] 2.1 README: где лежат `config.json`/`startup.log` по умолчанию и в переносимом режиме — проверить: путь из README совпадает с фактическим после запуска.
- [x] 2.2 Пересобрать `dist/OpsAgentInventory.exe`, прогнать смоук (окно, чтение реестра, добавление сервера с бэкапом) — проверить: сценарии проходят, размер и зависимости не выросли.
- [x] 2.3 `openspec validate fix-inventory-gui-launch --strict`, архивация — проверить: без ошибок, change в архиве.

## Workflow follow-up

- После архивации убедиться, что основная спека `inventory-gui` содержит новые пути и сценарий с недоступным AppData.

# Design

## Context

См. `proposal.md`. Воспроизведение: запуск `dist/OpsAgentInventory.exe` при недоступной записи в `%APPDATA%`/`%LOCALAPPDATA%` даёт `0xc0000409` (panic=abort) на этапе setup Tauri. Журнал не создаётся, потому что его каталог тоже в `%APPDATA%`. Тест с junction из `%LOCALAPPDATA%\ru.ops-agent.inventory` в записываемый каталог подтвердил: при доступном каталоге приложение работает полностью.

## Goals / Non-Goals

**Goals:** приложение запускается и пишет данные, даже если профиль недоступен; на обычной машине пути не меняются; ошибка создания окна видна пользователю.

**Non-Goals:** установщик, подпись, работа с сетевыми/read-only носителями без записи, миграция уже накопленных данных между каталогами.

## Decisions

### 1. Каталог данных с запасными вариантами

`config::resolve_data_dir()` перебирает по порядку:
1. `%APPDATA%\ops-agent-inventory`;
2. `<папка exe>\ops-agent-inventory-data`;
3. `%LOCALAPPDATA%\ops-agent-inventory`;
4. `%TEMP%\ops-agent-inventory`.

Кандидат принимается, только если `create_dir_all` и пробная запись файла прошли. Выбор кэшируется в `OnceLock`, поэтому `config.json`, `startup.log` и каталог WebView2 всегда в одном месте. Если не подошёл ни один вариант, остаётся `%TEMP%\ops-agent-inventory` — приложение попробует стартовать, а ошибки записи журнала не фатальны.

Альтернативы: junction в `%LOCALAPPDATA%` — создать нельзя, если запись запрещена; переменная `WEBVIEW2_USER_DATA_FOLDER` — wry передаёт каталог явно и игнорирует её; оставить только `%APPDATA%` — это и есть текущий отказ.

### 2. Окно создаётся вручную с явным каталогом WebView2

`tauri.conf.json` больше не содержит `app.windows`; в `setup` окно создаётся через `WebviewWindowBuilder` с `.data_directory(config::webview_dir())`. Каталог WebView2 выбирается отдельно: `%LOCALAPPDATA%\ops-agent-inventory\webview2`, если туда можно писать, иначе — рядом с остальными данными приложения. Так кэш WebView2 не попадает в Roaming-профиль, а Tauri не пытается сам создавать `%LOCALAPPDATA%\ru.ops-agent.inventory`. Ошибка `build()` пишется в журнал, показывается диалогом `rfd`, процесс завершается с кодом 1 — вместо паники `panic=abort` без сообщения.

### 3. Поведение по умолчанию прежнее

На машине с доступным профилем первый кандидат проходит проверку, поэтому `config.json` и `startup.log` остаются в `%APPDATA%\ops-agent-inventory`, а WebView2 — в `%APPDATA%\ops-agent-inventory\webview2` (раньше был `%LOCALAPPDATA%\ru.ops-agent.inventory`; перенос кэша безопасен, это не пользовательские данные).

### 4. Тесты

`config::tests`: выбор каталога и `is_writable` на `tempfile`; существующие тесты конфига/журнала не меняются. Проверка запуска — сборка release и запуск exe в среде с запрещённой записью в профиль: окно должно открыться, `startup.log` появиться в `ops-agent-inventory-data`.

## Risks / Trade-offs

- **Данные оказываются рядом с exe** → ожидаемо для переносимого режима; README объясняет, где искать конфиг.
- **Каталог рядом с exe read-only** (Program Files) → перебор идёт дальше, в `%LOCALAPPDATA%`/`%TEMP%`.
- **Данные в двух местах при смене прав** → путь выбирается один раз при старте; переносить ничего не нужно, кроме `lastPath`.
- **WebView2-кэш в Roaming** → размер небольшой; при желании выносится отдельно, на работу не влияет.

## Open Questions

Нет блокирующих.

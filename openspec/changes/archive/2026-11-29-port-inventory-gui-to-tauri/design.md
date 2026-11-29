# Design

## Context

См. `proposal.md` — Why. Текущее устройство: Electron-оболочка (`main.js`, `preload.js`) и отдельная веб-сборка одного HTML (`web/template.html` + `web/app.js` + модули `src/schema.js`, `src/markdown.js`, `src/validate.js`, стили `renderer/styles.css`). Разбор Markdown, валидация и сохранение покрыты `node:test`; веб-версия работает через File System Access API и не умеет резервные копии, конфиг и проверку хеша.

Целевая машина — Windows 10/11 без Node.js. На машине разработки проверено: Rust 1.100 + MSVC Build Tools собирают бинарник, WebView2 Runtime 158 установлен, сеть для crates.io доступна; .NET и Go отсутствуют. Electron на целевом ноутбуке падает до создания окна.

## Goals / Non-Goals

**Goals:** один переносимый `.exe` (цель — до ~10 МБ), паритет поведения Electron-версии, один исходник интерфейса для веб- и настольной версий, сохранение путей конфига и резервных копий.

**Non-Goals:** установщик, кодовая подпись, автообновление, встраивание WebView2 Runtime в поставку, перенос разбора Markdown на Rust, тёмная тема, SSH-проверки.

## Decisions

### 1. Tauri 2 со статическим фронтендом, без CLI и бандлера

`src-tauri/` — обычный Cargo-проект: `tauri-build` в `build.rs`, `tauri` 2, `frontendDist: "../dist-web"`. Сборка — `cargo build --release`, без `tauri-cli` и без `npm` в рантайме. Ассеты встраиваются в exe на этапе компиляции.

Альтернативы: `wry` напрямую — больше ручного кода IPC и конфигурации; egui/iced — интерфейс с нуля и потеря готовой вёрстки; Go + webview и C# — требуют установки тулчейнов, выигрыша нет.

### 2. Один HTML на две версии, бэкенд выбирается в рантайме

`web/native.js` при наличии `window.__TAURI__` публикует `window.OpsNative` с методами `init`, `pickFile`, `readInventory`, `writeInventory`, `setConfig`, `getConfig`. `web/app.js` использует его, если он есть, иначе остаётся на File System Access API. Один и тот же интерфейс и одни и те же модули разбора/валидации; нативные возможности (бэкапы, хеш, конфиг) включаются только в настольной версии.

`build-web.js` собирает два файла из одного шаблона:
- `dist-web/ops-agent-inventory.html` — для браузера, с мета-CSP;
- `dist-web/index.html` — для Tauri, без мета-CSP (политику задаёт `tauri.conf.json`), чтобы не пересекать две CSP и не блокировать IPC.

### 3. Узкий набор нативных команд

Через IPC ходят только примитивы (путь, текст, хеш, JSON конфига); Markdown разбирается и валидируется в JS, Rust не интерпретирует содержимое реестра.

| Команда | Вход | Выход |
|---|---|---|
| `init_config` | — | `{config}` |
| `pick_file` | — | `path \| null` |
| `read_inventory` | `path` | `{path, text, hash}` или ошибка |
| `write_inventory` | `{filePath, text, expectedHash, force}` | `{ok, hash, backupPath}` или `{ok:false, code:"CONFLICT"}` |
| `set_config` | `patch` | обновлённый конфиг |
| `get_config` | — | конфиг |

Окно: 1180×820, минимум 940×620, фон `#F6F6F7`, заголовок `ops-agent — Серверы`; `withGlobalTauri: true`, одна capability для окна `main` с `core:default`.

### 4. Сохранение — паритет с Electron

Rust-модуль `save`: чтение с SHA-256 (`sha2`), проверка `expectedHash` (кроме `force`), резервная копия `<имя>.bak-<ISO-время>` (двоеточия и точки заменены на `-`), хранение 5 последних, атомарная запись через временный файл в том же каталоге и `rename`. Формат имени бэкапа совпадает с текущим, поэтому старые копии не теряются.

### 5. Конфиг и журнал — прежние пути

Каталог `%APPDATA%\ops-agent-inventory` (`dirs::config_dir()` + литерал), файлы `config.json` и `startup.log`. `config.json` — объект, `set_config` сливает патч с текущим значением. Журнал дописывается строками `время сообщение`, при превышении 256 КБ остаются последние 200 строк — как в Electron. Ошибки записи журнала не мешают запуску.

### 6. Проверка WebView2 до старта

Перед инициализацией Tauri читаем версию WebView2 из реестра (`{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` в HKLM 32/64 и HKCU). Если версии нет — показываем диалог `rfd` с требованием установить WebView2 Runtime и выходим с кодом 1, вместо молчаливого падения. Ошибку `run()` также пишем в журнал и показываем диалогом.

### 7. Сборка и размер

Release-профиль: `lto = true`, `codegen-units = 1`, `opt-level = "s"`, `strip = true`, `panic = "abort"`, `windows_subsystem = "windows"`. `npm run build:app` = `build:web` + `cargo build --release` + копирование в `dist/OpsAgentInventory.exe`. Ожидаемый размер 4–8 МБ; факт фиксируется в README после замера.

### 8. Тесты

JS-тесты (`node:test`) остаются для схемы, Markdown и валидации; `test/save.test.js` заменяется Rust-тестами (`tempfile`): хеш/конфликт/`force`, бэкап и prune, атомарность, конфиг, ротация журнала. GUI-паритет проверяется смоук-сценарием на копии реального `inventory.md`.

### 9. Удаление Electron

Удаляются `main.js`, `preload.js`, `renderer/index.html`, `renderer/app.js`, `src/save.js`, `test/save.test.js`, зависимости `electron` и `@electron/packager`, старая папка `dist/`. `renderer/styles.css` переезжает в `web/styles.css`; `renderer/` удаляется. `dist/` и `src-tauri/target/` — в `.gitignore`.

## Risks / Trade-offs

- **WebView2 отсутствует на машине** → диалог с требованием установить runtime + ссылка в README; встраивание runtime отложено (увеличило бы поставку).
- **CSP/IPC-конфликт** → для Tauri собирается HTML без мета-CSP, политика задаётся конфигом Tauri; проверяется первым же запуском.
- **Блокирующий диалог `rfd`** → короткий модальный вызов; при подвисании заменяется на `tauri-plugin-dialog`.
- **Неподписанный exe и антивирус** → та же ситуация, что с Electron; фиксируется в README.
- **Размер больше ожидаемого** → `strip`/`lto`/`opt-level=s`; при превышении 10 МБ обсуждается отказ от неиспользуемых фич Tauri.
- **Расхождение веб- и настольной версий** → общий JS, различия только в адаптере; смоук на обеих версиях.
- **Сборка требует Rust + MSVC + сеть** → только на машине разработки; на рабочую машину копируется готовый exe.

## Migration Plan

1. Собрать Tauri-exe рядом с Electron, проверить паритет на копии `inventory.md`.
2. Переключить сборку и документацию на `dist/OpsAgentInventory.exe`, удалить Electron-файлы и старую папку `dist/`.
3. Конфиг и бэкапы не мигрируют: пути и формат имён сохранены, `lastPath` подхватывается.
4. Откат — вернуть Electron-версию из git (архивный change `2026-11-29-add-inventory-gui`).

## Open Questions

Нет блокирующих: установщик, подпись, автообновление и встраивание WebView2 отложены осознанно.

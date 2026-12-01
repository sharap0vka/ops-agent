# Tasks

## 1. Схема и валидация

- [x] 1.1 Обновить `src/schema.js`: восемь групп с описаниями, новые поля `ssh_user`/`ssh_port`/`ssh_key_path`/`log_rotation`/`extra_logs`, виды `radio`/`version`/`logs`, примеры и подсказки, значения по умолчанию `CentOS 9 (BitrixVM)` и `8.0`; проверить `node --test --test-isolation=none test/validate.test.js test/yaml.test.js`.
- [x] 1.2 Обновить `src/validate.js`: порт SSH 1–65535, URL только `http(s)://`, версия MySQL `5.7/8.0/8.4` с сохранением старых `8.0.36` при чтении, непустые строки `extra_logs`, проверка секретов в новых полях; проверить тестами `validate.test.js` и `checks.test.js`.
- [x] 1.3 Обновить `src/legacy.js`/`src/markdown.js`: старый Markdown-импорт разбирает одну строку `SSH` в три поля; проверить `node --test --test-isolation=none test/legacy.test.js test/markdown.test.js`.

## 2. YAML и миграция

- [x] 2.1 Добавить в `src/yaml.js` разбор и запись `extra_logs` как inline-массива строк `label = path`, включая ошибку разбора для строк без `=`; проверить round-trip тестом в `test/yaml.test.js`.
- [x] 2.2 Реализовать чтение старого ключа `ssh` и распределение по трём новым ключам (1, 2 и 3 части, `TODO(user)`, сохранение старого значения комментарием при наличии новых ключей); проверить тестами parse/serialize.
- [x] 2.3 Обновить `todoCount`/`filledCount` и `serialize` для новых полей, пустого `extra_logs` и значений по умолчанию; проверить, что `emptyServer()` сериализуется и читается без потерь.

## 3. Проверка хоста

- [x] 3.1 Добавить `src-tauri/src/hostcheck.rs`: валидация имени, DNS-резолв, ICMP через системный `ping` с таймаутом, различение ошибок `dns`/`ping`/`invalid`; покрыть `normalize_host` unit-тестами и прогнать `cargo test --manifest-path src-tauri/Cargo.toml`.
- [x] 3.2 Зарегистрировать асинхронную команду `check_host` в `commands.rs` и `main.rs`, добавить `checkHost` в `web/native.js` и недоступность в `web/browser.js`; проверить `cargo test` и отсутствие сетевых вызовов из браузерного адаптера.

## 4. Форма и оформление

- [x] 4.1 Переписать `fieldRow` в `web/app.js`: убрать передачу `null` в `append`, добавить контролы `radio` (ОС + «Другая»), `version` (MySQL), `logs` (добавить/удалить строки), примеры и подсказки; проверить в Chromium, что под полями нет `null` и все контролы меняют значение.
- [x] 4.2 Добавить проверку FQDN в форму: кнопка «Проверить», авто-проверка после ухода из поля, состояния `is-checking`/`is-ok`/`is-bad`, текст ошибки под полем, сброс статуса при вводе, недоступность в браузере; проверить успех и ошибку вручную и через `visual/smoke.mjs`.
- [x] 4.3 Перестроить форму по восьми группам с заголовками и описаниями, вынести широкие поля, добавить стили радио-карточек, строк логов и статусов в `web/styles.css`; проверить скриншотами 1440 и 390 px в светлой и тёмной темах, без горизонтального скролла.
- [x] 4.4 Обновить `visual/smoke.mjs`: проверка отсутствия литерала `null` в форме, наличия восьми групп, работы добавления/удаления лога и сброса статуса FQDN; прогнать сценарий на `dist-web/fixture.html`.

## 5. Данные, документация и сборка

- [x] 5.1 Обновить `ops-agent/servers/inventory.yaml`: заменить `ssh` на три ключа, добавить `log_rotation` и `extra_logs`, не выдумывая фактов; проверить разбор и отсутствие ошибок проверки каталога.
- [x] 5.2 Обновить `docs/ops-agent-spec.md` (раздел 4.2), `tools/inventory-gui/README.md` (формат реестра, новые контролы, проверка FQDN и её ограничение) и `docs/dev-notes.md`, если там есть устаревшее описание формы.
- [x] 5.3 Собрать `npm run build:web` и `npm run build:app`, проверить, что `dist-web/ops-agent-inventory.html`, `dist-web/fixture.html` и `dist/OpsAgentInventory.exe` обновились, а приложение открывает форму.

## 6. Интеграция и приёмка

- [x] 6.1 Прогнать `node --test --test-isolation=none` и `cargo test --manifest-path tools/inventory-gui/src-tauri/Cargo.toml`; все тесты зелёные.
- [x] 6.2 Прогнать `openspec validate improve-server-form-usability --strict` и `openspec validate --all --strict`; ошибок нет.
- [x] 6.3 Проверить вручную: новый сервер с дефолтами, старый сервер с миграцией `ssh`, успешная и неуспешная проверка FQDN, сохранение и повторное открытие `inventory.yaml`, отсутствие `null` и горизонтального скролла на 390 px.

## Workflow follow-up

- Архивировать change после ревью и зелёных проверок.
- Проверить архивную спеку и обновить `docs/dev-notes.md`, если решение о проверке хоста нужно зафиксировать как отложенное ограничение.

(function () {
    'use strict';

    const { FIELDS, GROUPS, ROLES } = window.OpsSchema;
    const { parse, serialize } = window.OpsMarkdown;
    const { validateServer, flattenNotes } = window.OpsValidate;

    const $ = (id) => document.getElementById(id);
    const nativeApi = window.OpsNative || null;

    const state = {
        doc: null,
        fileHandle: null,
        fileName: '',
        filePath: null,
        text: '',
        hash: '',
        search: '',
        editing: null,
        toastTimer: null,
        native: null
    };

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    }

    function stripBackticks(value) {
        return String(value == null ? '' : value).trim().replace(/^`+|`+$/g, '').trim();
    }

    function isTodoValue(value) {
        return /^TODO\(user\)/i.test(stripBackticks(value));
    }

    function isUnknown(value) {
        const v = String(value == null ? '' : value).trim();
        return v === '' || isTodoValue(v);
    }

    function todoCount(server) {
        return FIELDS.filter((field) => isUnknown((server.fields || {})[field.key])).length;
    }

    function plural(n, one, few, many) {
        const mod10 = n % 10;
        const mod100 = n % 100;
        if (mod10 === 1 && mod100 !== 11) return one;
        if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
        return many;
    }

    async function hashText(text) {
        if (window.crypto && window.crypto.subtle) {
            const bytes = new TextEncoder().encode(text);
            const digest = await window.crypto.subtle.digest('SHA-256', bytes);
            return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
        }
        let hash = 0;
        for (let i = 0; i < text.length; i += 1) {
            hash = (hash * 31 + text.charCodeAt(i)) | 0;
        }
        return String(hash);
    }

    function shortenPath(filePath) {
        if (!filePath) return 'файл не выбран';
        return String(filePath)
            .split(/[\\/]/)
            .slice(-2)
            .join('/');
    }

    /* ---------- открытие и сохранение файла ---------- */

    function supportsFileSystemAccess() {
        return typeof window.showOpenFilePicker === 'function';
    }

    async function pickFile() {
        if (nativeApi) {
            try {
                const picked = await nativeApi.pickFile();
                if (picked) await loadNative(picked);
            } catch (error) {
                showBanner(`Не удалось выбрать файл: ${error && error.message ? error.message : error}`);
            }
            return;
        }
        if (supportsFileSystemAccess()) {
            try {
                const [handle] = await window.showOpenFilePicker({
                    types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }],
                    multiple: false
                });
                await loadHandle(handle);
                return;
            } catch (error) {
                if (error && error.name === 'AbortError') return;
            }
        }
        $('file-input').click();
    }

    async function loadHandle(handle) {
        const file = await handle.getFile();
        const text = await file.text();
        state.fileHandle = handle;
        state.fileName = file.name;
        applyText(text);
    }

    async function loadFromInput(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        const text = await file.text();
        state.fileHandle = null;
        state.fileName = file.name;
        applyText(text);
        event.target.value = '';
    }

    async function applyText(text, hash) {
        state.text = text;
        state.hash = hash || (await hashText(text));
        state.doc = parse(text);
        if (state.native) {
            $('file-name').textContent = shortenPath(state.filePath);
            $('file-name').title = state.filePath || '';
        } else {
            $('file-name').textContent = state.fileName || 'файл не выбран';
            $('file-name').title = state.fileName;
        }
        renderBanner();
        renderList();
    }

    async function loadNative(filePath) {
        const result = await nativeApi.readInventory(filePath);
        if (!result.ok) {
            state.doc = null;
            state.filePath = null;
            $('file-name').textContent = shortenPath(filePath);
            $('file-name').title = filePath;
            showBanner(`Не удалось прочитать файл: ${result.message}`);
            renderList();
            return;
        }
        state.filePath = result.path;
        state.fileName = result.path;
        await applyText(result.text, result.hash);
        try {
            await nativeApi.setConfig({ lastPath: result.path });
        } catch {
            /* запомнить путь не критично для работы */
        }
    }

    function renderBanner() {
        const doc = state.doc;
        if (!doc) return hideBanner();
        if (doc.missingSection) {
            return showBanner('В файле нет секции «## Серверы». Добавьте её вручную — приложение файл не переписывает.');
        }
        if (doc.duplicateNames.length > 0) {
            return showBanner(`Повторяющиеся имена серверов: ${doc.duplicateNames.join(', ')}. Исправьте вручную.`);
        }
        if (doc.outerServers.length > 0) {
            return showBanner(
                `Выше секции «## Серверы» есть записи (${doc.outerServers.join(', ')}): они не редактируются. Перенесите их в секцию вручную.`
            );
        }
        hideBanner();
    }

    async function saveText(text) {
        if (!state.fileHandle) {
            const blob = new Blob([text], { type: 'text/markdown' });
            const url = URL.createObjectURL(blob);
            const link = el('a');
            link.href = url;
            link.download = state.fileName || 'inventory.md';
            link.click();
            URL.revokeObjectURL(url);
            return true;
        }
        const writable = await state.fileHandle.createWritable();
        await writable.write(text);
        await writable.close();
        return true;
    }

    async function readCurrentFromHandle() {
        if (!state.fileHandle) return null;
        const file = await state.fileHandle.getFile();
        return file.text();
    }

    /* ---------- список ---------- */

    function renderList() {
        const list = $('list');
        const empty = $('empty');
        list.textContent = '';

        if (!state.doc) {
            empty.classList.remove('hidden');
            $('subtitle').textContent = 'файл не выбран';
            return;
        }

        const servers = state.doc.servers;
        const visible = servers.filter(matchesSearch);
        $('subtitle').textContent = `${servers.length} ${plural(servers.length, 'сервер', 'сервера', 'серверов')}`;

        if (visible.length === 0) {
            empty.classList.remove('hidden');
            empty.querySelector('h2').textContent = servers.length === 0 ? 'Серверов пока нет' : 'Ничего не найдено';
            empty.querySelector('p').textContent =
                servers.length === 0
                    ? 'Добавьте первый сервер — он появится в реестре и станет доступен агенту.'
                    : 'Попробуйте другой запрос.';
            return;
        }

        empty.classList.add('hidden');
        for (const server of visible) list.append(serverCard(server));
    }

    function matchesSearch(server) {
        if (!state.search) return true;
        const fields = server.fields || {};
        return [server.name, fields.roles, fields.os]
            .map((value) => stripBackticks(value).toLowerCase())
            .join(' ')
            .includes(state.search);
    }

    function serverCard(server) {
        const card = el('article', 'card');

        const head = el('div', 'card-head');
        head.append(el('h3', 'card-title', server.name));
        const todos = todoCount(server);
        head.append(
            todos > 0 ? el('span', 'badge badge-warn', `${todos} TODO`) : el('span', 'badge badge-ok', 'заполнен')
        );
        card.append(head);

        const meta = el('div', 'card-meta');
        const roles = stripBackticks((server.fields || {}).roles);
        if (roles && !isTodoValue(roles)) {
            for (const role of roles.split(',').map((item) => item.trim()).filter(Boolean)) {
                meta.append(el('span', 'pill', role));
            }
        }
        const os = stripBackticks((server.fields || {}).os);
        if (os && !isTodoValue(os)) meta.append(el('span', 'card-os', os));
        if (meta.childElementCount > 0) card.append(meta);

        if (server.extraLines && server.extraLines.length > 0) {
            card.append(el('div', 'card-extra', `дополнительных строк в блоке: ${server.extraLines.length}`));
        }

        const actions = el('div', 'card-actions');
        const edit = el('button', 'btn btn-soft', 'Изменить');
        edit.addEventListener('click', () => openEditor(server.name));
        actions.append(edit);
        card.append(actions);

        return card;
    }

    /* ---------- форма ---------- */

    function openEditor(name) {
        if (!state.doc) {
            toast('Сначала откройте реестр');
            return;
        }
        const server = name ? state.doc.servers.find((item) => item.name === name) : null;
        state.editing = {
            originalName: server ? server.name : null,
            isNew: !server,
            fields: Object.assign({}, server ? server.fields : {}),
            extraLines: server ? [...server.extraLines] : []
        };

        $('editor-title').textContent = server ? `Сервер ${server.name}` : 'Новый сервер';
        $('editor-subtitle').textContent = server
            ? 'Правка записи в секции «Серверы»'
            : 'Заполните, что известно; остальное можно отметить как неизвестное';
        $('f-name').value = server ? server.name : '';
        $('e-name').textContent = '';
        $('form-errors').textContent = '';

        renderForm();
        $('editor').classList.remove('hidden');
        $('f-name').focus();
    }

    function closeEditor() {
        state.editing = null;
        $('editor').classList.add('hidden');
    }

    function renderForm() {
        const container = $('form-groups');
        container.textContent = '';
        for (const group of GROUPS) {
            const fields = FIELDS.filter((field) => field.group === group.key && field.key !== 'name');
            if (fields.length === 0) continue;
            container.append(el('div', 'group-title', group.title));
            for (const field of fields) container.append(fieldRow(field, state.editing));
        }
    }

    function fieldRow(field, editing) {
        const wrapper = el('div', 'field');
        const label = el('label', 'field-label', field.label);
        const control = field.key === 'notes' ? el('textarea', 'textarea') : el('input', 'input');
        if (field.key !== 'notes') control.type = 'text';
        control.spellcheck = false;
        control.autocomplete = 'off';

        const value = editing.fields[field.key] || '';
        const unknown = isUnknown(value);
        control.value = unknown ? '' : stripBackticks(value);
        control.disabled = unknown;

        const toggle = el('label', 'unknown');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = unknown;
        toggle.append(checkbox, document.createTextNode(' неизвестно'));

        control.addEventListener('input', () => {
            editing.fields[field.key] = control.value;
        });

        checkbox.addEventListener('change', () => {
            if (checkbox.checked) {
                editing.fields[field.key] = `TODO(user): ${field.label}`;
                control.value = '';
                control.disabled = true;
            } else {
                editing.fields[field.key] = '';
                control.disabled = false;
                control.focus();
            }
        });

        const error = el('div', 'field-error');
        error.dataset.field = field.key;

        if (field.kind === 'roles') {
            wrapper.append(label, control, el('div', 'field-hint', `Допустимые роли: ${ROLES.join(', ')}`), toggle, error);
        } else if (field.kind === 'boolean') {
            wrapper.append(label, control, el('div', 'field-hint', 'да или нет'), toggle, error);
        } else {
            wrapper.append(label, control, toggle, error);
        }
        return wrapper;
    }

    async function saveServer() {
        const editing = state.editing;
        if (!editing || !state.doc) return;

        const name = $('f-name').value.trim();
        const fields = Object.assign({}, editing.fields);
        fields.notes = flattenNotes(fields.notes || '');
        const server = { name, fields, extraLines: editing.extraLines };

        const clone = Object.assign({}, state.doc, {
            servers: state.doc.servers.map((item) => Object.assign({}, item))
        });
        if (editing.isNew) {
            clone.servers.push(server);
        } else {
            const index = clone.servers.findIndex((item) => item.name === editing.originalName);
            if (index >= 0) clone.servers[index] = server;
            else clone.servers.push(server);
        }

        const errors = validateServer(server, clone.servers, editing.originalName || name);
        if (errors.length > 0) {
            showFormErrors(errors);
            return;
        }

        const text = serialize(clone);
        if (nativeApi) {
            await saveNative(text, name, false);
            return;
        }
        const current = await readCurrentFromHandle();
        if (current !== null && (await hashText(current)) !== state.hash) {
            showConflict(clone, text, name);
            return;
        }

        await finalizeSave(text, name);
    }

    async function finalizeSave(text, changedName) {
        try {
            await saveText(text);
            closeEditor();
            await applyText(text);
            toast(`Сохранено: ${state.fileName || 'файл'}`);
        } catch (error) {
            showBanner(`Не удалось сохранить: ${error.message}`);
        }
    }

    async function saveNative(text, changedName, force) {
        if (!state.filePath) {
            showBanner('Сначала откройте файл реестра');
            return;
        }
        const result = await nativeApi.writeInventory({
            filePath: state.filePath,
            expectedHash: state.hash,
            text,
            force: Boolean(force)
        });
        if (result.ok) {
            hideModal();
            closeEditor();
            await applyText(text, result.hash);
            toast(`Сохранено. Резервная копия: ${shortenPath(result.backupPath)}`);
            return;
        }
        if (result.code === 'CONFLICT') {
            showConflictNative(text, changedName);
            return;
        }
        showBanner(result.message || 'Не удалось сохранить файл');
    }

    function showFormErrors(errors) {
        for (const node of document.querySelectorAll('.field-error')) node.textContent = '';
        $('e-name').textContent = '';
        $('form-errors').textContent = '';
        for (const error of errors) {
            if (error.field === 'name') {
                $('e-name').textContent = error.message;
                continue;
            }
            const node = document.querySelector(`.field-error[data-field="${error.field}"]`);
            if (node) node.textContent = error.message;
        }
    }

    /* ---------- диалоги ---------- */

    function showModal(title, text, actions) {
        $('modal-title').textContent = title;
        $('modal-text').textContent = text;
        const container = $('modal-actions');
        container.textContent = '';
        for (const action of actions) {
            const button = el('button', action.primary ? 'btn btn-primary' : 'btn btn-soft', action.label);
            button.addEventListener('click', action.onClick);
            container.append(button);
        }
        $('modal').classList.remove('hidden');
    }

    function hideModal() {
        $('modal').classList.add('hidden');
    }

    function showConflict(docClone, text, changedName) {
        showModal(
            'Файл изменён снаружи',
            'Реестр изменился после открытия. Перезагрузите файл, чтобы не потерять чужие правки, или перезапишите его своими.',
            [
                {
                    label: 'Перезагрузить',
                    onClick: async () => {
                        hideModal();
                        closeEditor();
                        if (state.fileHandle) await loadHandle(state.fileHandle);
                    }
                },
                {
                    label: 'Перезаписать',
                    primary: true,
                    onClick: async () => {
                        hideModal();
                        await finalizeSave(text, changedName);
                    }
                }
            ]
        );
    }

    function showConflictNative(text, changedName) {
        showModal(
            'Файл изменён снаружи',
            'Реестр изменился после открытия. Перезагрузите файл, чтобы не потерять чужие правки, или перезапишите его своими.',
            [
                {
                    label: 'Перезагрузить',
                    onClick: async () => {
                        hideModal();
                        closeEditor();
                        if (state.filePath) await loadNative(state.filePath);
                    }
                },
                {
                    label: 'Перезаписать',
                    primary: true,
                    onClick: async () => {
                        hideModal();
                        await saveNative(text, changedName, true);
                    }
                }
            ]
        );
    }

    function showBanner(text) {
        $('banner').textContent = text;
        $('banner').classList.remove('hidden');
    }

    function hideBanner() {
        $('banner').classList.add('hidden');
    }

    function toast(text) {
        const node = $('toast');
        node.textContent = text;
        node.classList.remove('hidden');
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => node.classList.add('hidden'), 5000);
    }

    /* ---------- старт ---------- */

    async function init() {
        $('pick').addEventListener('click', pickFile);
        $('empty-pick').addEventListener('click', pickFile);
        $('file-input').addEventListener('change', loadFromInput);
        $('add').addEventListener('click', () => openEditor(null));
        $('close-editor').addEventListener('click', closeEditor);
        $('cancel').addEventListener('click', closeEditor);
        $('save').addEventListener('click', saveServer);
        $('search').addEventListener('input', (event) => {
            state.search = event.target.value.trim().toLowerCase();
            renderList();
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && state.editing) closeEditor();
            if (event.ctrlKey && event.key.toLowerCase() === 's' && state.editing) {
                event.preventDefault();
                saveServer();
            }
            if (event.ctrlKey && event.key.toLowerCase() === 'n') {
                event.preventDefault();
                openEditor(null);
            }
        });

        if (nativeApi) {
            state.native = nativeApi;
            try {
                const info = await nativeApi.init();
                const lastPath = info && info.config ? info.config.lastPath : null;
                if (lastPath) await loadNative(lastPath);
                else renderList();
            } catch (error) {
                showBanner(`Не удалось загрузить настройки: ${error && error.message ? error.message : error}`);
                renderList();
            }
        } else {
            renderList();
        }
        document.body.dataset.appReady = '1';
    }

    init().catch((error) => {
        showBanner(`Ошибка запуска интерфейса: ${error && error.message ? error.message : error}`);
    });
})();

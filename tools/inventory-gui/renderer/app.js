'use strict';

const state = {
    fields: [],
    groups: [],
    roles: [],
    doc: null,
    filePath: null,
    hash: null,
    search: '',
    editing: null,
    toastTimer: null
};

const $ = (id) => document.getElementById(id);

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
    return state.fields.filter((field) => {
        const value = (server.fields || {})[field.key];
        return isUnknown(value);
    }).length;
}

function flattenNotes(value) {
    return String(value == null ? '' : value)
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .join('; ');
}

function shortenPath(filePath) {
    if (!filePath) return 'файл не выбран';
    const parts = filePath.split(/[\\/]/);
    return parts.slice(-2).join('/');
}

/* ---------- инициализация ---------- */

async function init() {
    const info = await window.api.init();
    state.fields = info.schema.fields;
    state.groups = info.schema.groups;
    state.roles = info.schema.roles;

    $('pick').addEventListener('click', pickFile);
    $('add').addEventListener('click', () => openEditor(null));
    $('empty-add').addEventListener('click', () => openEditor(null));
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

    const config = info.config || {};
    if (config.lastPath) {
        await loadFile(config.lastPath);
    } else {
        renderList();
    }
}

async function pickFile() {
    const picked = await window.api.pickFile();
    if (picked) await loadFile(picked);
}

async function loadFile(filePath) {
    const result = await window.api.readInventory(filePath);
    if (!result.ok) {
        state.doc = null;
        state.filePath = null;
        $('file-name').textContent = shortenPath(filePath);
        showBanner(`Не удалось прочитать файл: ${result.message}`);
        renderList();
        return;
    }
    state.doc = result.doc;
    state.filePath = result.path;
    state.hash = result.hash;
    await window.api.setConfig({ lastPath: result.path });
    $('file-name').textContent = shortenPath(result.path);
    $('file-name').title = result.path;

    if (result.doc.missingSection) {
        showBanner('В файле нет секции «## Серверы». Добавьте её вручную — приложение файл не переписывает.');
    } else if (result.doc.duplicateNames && result.doc.duplicateNames.length > 0) {
        showBanner(`Повторяющиеся имена серверов: ${result.doc.duplicateNames.join(', ')}. Исправьте вручную.`);
    } else if (result.doc.outerServers && result.doc.outerServers.length > 0) {
        showBanner(
            `Выше секции «## Серверы» есть записи (${result.doc.outerServers.join(', ')}): они не редактируются. Перенесите их в секцию вручную.`
        );
    } else {
        hideBanner();
    }
    renderList();
}

/* ---------- список ---------- */

function renderList() {
    const list = $('list');
    const empty = $('empty');
    list.textContent = '';

    if (!state.doc) {
        empty.classList.remove('hidden');
        empty.querySelector('h2').textContent = 'Реестр не выбран';
        empty.querySelector('p').textContent = 'Выберите файл servers/inventory.md в меню слева.';
        $('subtitle').textContent = 'файл не выбран';
        return;
    }

    const servers = state.doc.servers || [];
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

function plural(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
    return many;
}

function matchesSearch(server) {
    if (!state.search) return true;
    const fields = server.fields || {};
    const haystack = [server.name, fields.roles, fields.os]
        .map((value) => stripBackticks(value).toLowerCase())
        .join(' ');
    return haystack.includes(state.search);
}

function serverCard(server) {
    const card = el('article', 'card');

    const head = el('div', 'card-head');
    head.append(el('h3', 'card-title', server.name));
    const todos = todoCount(server);
    head.append(
        todos > 0
            ? el('span', 'badge badge-warn', `${todos} TODO`)
            : el('span', 'badge badge-ok', 'заполнен')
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
        toast('Сначала выберите файл реестра');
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
    const editing = state.editing;

    for (const group of state.groups) {
        const fields = state.fields.filter((field) => field.group === group.key && field.key !== 'name');
        if (fields.length === 0) continue;

        container.append(el('div', 'group-title', group.title));
        for (const field of fields) container.append(fieldRow(field, editing));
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
        wrapper.append(label, control, el('div', 'field-hint', `Допустимые роли: ${state.roles.join(', ')}`), toggle, error);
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

    const check = await window.api.validate({
        server,
        all: clone.servers,
        originalName: editing.originalName || name
    });
    if (check.errors && check.errors.length > 0) {
        showFormErrors(check.errors);
        return;
    }

    $('form-errors').textContent = '';
    await doSave(clone, name, false);
}

async function doSave(doc, changedName, force) {
    const result = await window.api.writeInventory({
        filePath: state.filePath,
        expectedHash: state.hash,
        doc,
        changedNames: [changedName],
        force
    });

    if (result.ok) {
        hideModal();
        closeEditor();
        await loadFile(state.filePath);
        toast(`Сохранено. Резервная копия: ${shortenPath(result.backupPath)}`);
        return;
    }

    if (result.code === 'CONFLICT') {
        showConflict(doc, changedName);
        return;
    }
    if (result.code === 'VALIDATION') {
        showFormErrors(result.errors || []);
        return;
    }
    showBanner(result.message || 'Не удалось сохранить файл');
}

function showFormErrors(errors) {
    for (const node of document.querySelectorAll('.field-error')) node.textContent = '';
    $('e-name').textContent = '';
    $('form-errors').textContent = '';

    const other = [];
    for (const error of errors) {
        if (error.field === 'name') {
            $('e-name').textContent = error.message;
            continue;
        }
        const node = document.querySelector(`.field-error[data-field="${error.field}"]`);
        if (node) node.textContent = error.message;
        else other.push(error.message);
    }

    if (other.length > 0) {
        const list = el('ul');
        for (const message of other) list.append(el('li', null, message));
        $('form-errors').append(el('div', null, 'Проверьте значения:'), list);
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

function showConflict(doc, changedName) {
    showModal(
        'Файл изменён снаружи',
        'Реестр изменился после загрузки. Перезагрузите файл, чтобы не потерять чужие правки, или перезапишите его своими.',
        [
            {
                label: 'Перезагрузить',
                onClick: async () => {
                    hideModal();
                    closeEditor();
                    await loadFile(state.filePath);
                }
            },
            {
                label: 'Перезаписать',
                primary: true,
                onClick: async () => {
                    hideModal();
                    await doSave(doc, changedName, true);
                }
            }
        ]
    );
}

function showBanner(text) {
    const banner = $('banner');
    banner.textContent = text;
    banner.classList.remove('hidden');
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

init().catch((error) => {
    showBanner(`Ошибка запуска интерфейса: ${error.message}`);
});

(function () {
    'use strict';

    const { FIELDS, GROUPS, ROLES, isTodo, todoFor, fieldByKey, emptyServer, normalizeLogs, fieldVisible } = window.OpsSchema;
    const Yaml = window.OpsYaml;
    const Validate = window.OpsValidate;
    const Legacy = window.OpsLegacy;
    const Checks = window.OpsChecks;
    const Diff = window.OpsDiff;
    const Render = window.OpsMarkdownRender;
    const native = window.OpsNative || null;
    const browser = !native && window.OpsBrowser ? window.OpsBrowser.createBrowserAdapter() : null;

    const INVENTORY_REL = 'servers/inventory.yaml';
    const THEME_KEY = 'ops-agent-theme';
    const $ = (id) => document.getElementById(id);
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const themeMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    const state = {
        adapter: null,
        mode: 'none',
        root: null,
        rootLabel: '',
        scan: null,
        files: {},
        hashes: {},
        mods: {},
        inventory: null,
        checks: { issues: [], summary: { errors: 0, warnings: 0, infos: 0 } },
        route: { name: 'overview', param: null },
        serverQuery: '',
        serverFilterTodo: false,
        editing: null,
        docSearch: '',
        docTab: 'preview',
        docCurrent: null,
        docEditing: null,
        checkFilter: 'all',
        history: { loading: false, loaded: false, items: [], error: null },
        diagnostics: null,
        inventoryBackups: [],
        fileHandle: null,
        fileName: '',
        fileHash: '',
        palette: { items: [], filtered: [], index: 0, open: false, lastFocus: null },
        toastTimer: null,
        lastFocus: null,
        modalOpen: false
    };

    /* ---------- DOM ---------- */

    function h(tag, props, ...children) {
        const node = document.createElement(tag);
        if (props) {
            for (const [key, value] of Object.entries(props)) {
                if (value === undefined || value === null || value === false) continue;
                if (key === 'class') node.className = value;
                else if (key === 'text') node.textContent = value;
                else if (key === 'dataset') Object.assign(node.dataset, value);
                else if (key === 'value' && 'value' in node) node.value = value;
                else if (key === 'innerHTML') node.innerHTML = value;
                else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
                else node.setAttribute(key, value === true ? '' : String(value));
            }
        }
        for (const child of children.flat(Infinity)) {
            if (child === undefined || child === null || child === false) continue;
            node.append(child instanceof Node ? child : document.createTextNode(String(child)));
        }
        return node;
    }

    function icon(name) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'icon');
        svg.setAttribute('aria-hidden', 'true');
        const use = document.createElementNS(SVG_NS, 'use');
        use.setAttribute('href', `#i-${name}`);
        svg.append(use);
        return svg;
    }

    function clear(node) {
        while (node.firstChild) node.removeChild(node.firstChild);
        return node;
    }

    /* ---------- тема ---------- */

    function themeMode() {
        const value = document.documentElement.getAttribute('data-theme-mode');
        return value === 'light' || value === 'dark' || value === 'auto' ? value : 'auto';
    }

    function applyTheme(mode, options = {}) {
        const safe = mode === 'light' || mode === 'dark' || mode === 'auto' ? mode : 'auto';
        const dark = safe === 'dark' || (safe === 'auto' && themeMedia && themeMedia.matches);
        document.documentElement.setAttribute('data-theme-mode', safe);
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
        const meta = $('theme-color');
        if (meta) meta.setAttribute('content', dark ? '#0c0d0b' : '#f1ede4');
        for (const button of document.querySelectorAll('.theme-btn')) {
            button.setAttribute('aria-pressed', button.dataset.themeValue === safe ? 'true' : 'false');
        }
        if (options.persist !== false) {
            try {
                localStorage.setItem(THEME_KEY, safe);
            } catch {
                /* тема останется в рамках сессии */
            }
        }
    }

    function initTheme() {
        applyTheme(themeMode(), { persist: false });
        if (!themeMedia) return;
        const onChange = () => {
            if (themeMode() === 'auto') applyTheme('auto', { persist: false });
        };
        if (typeof themeMedia.addEventListener === 'function') themeMedia.addEventListener('change', onChange);
        else if (typeof themeMedia.addListener === 'function') themeMedia.addListener(onChange);
    }

    function plural(n, one, few, many) {
        const mod10 = n % 10;
        const mod100 = n % 100;
        if (mod10 === 1 && mod100 !== 11) return one;
        if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
        return many;
    }

    function stripTicks(value) {
        return String(value == null ? '' : value)
            .trim()
            .replace(/^`+|`+$/g, '')
            .trim();
    }

    function isUnknownValue(value) {
        if (Array.isArray(value)) return value.length === 0;
        if (value == null) return true;
        const text = String(value).trim();
        return text === '' || isTodo(text);
    }

    function formatDate(seconds) {
        if (!seconds) return '—';
        try {
            return new Date(seconds * 1000).toLocaleString('ru-RU', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return '—';
        }
    }

    function formatBytes(bytes) {
        const value = Number(bytes) || 0;
        if (value < 1024) return `${value} Б`;
        if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} КБ`;
        return `${(value / 1024 / 1024).toFixed(1)} МБ`;
    }

    function kindLabel(kind) {
        return (
            {
                inventory: 'реестр',
                playbook: 'плейбук',
                template: 'шаблон',
                instructions: 'инструкции',
                readme: 'README'
            }[kind] || kind
        );
    }

    function severityIcon(severity) {
        return severity === 'error' ? 'alert' : severity === 'warning' ? 'warning' : 'info';
    }

    function severityLabel(severity) {
        return severity === 'error' ? 'Ошибка' : severity === 'warning' ? 'Предупреждение' : 'Подсказка';
    }

    function routeHash(hash) {
        if (!hash.startsWith('#')) hash = `#/${hash}`;
        location.hash = hash;
    }

    function parseHash() {
        const raw = location.hash.replace(/^#\/?/, '');
        const parts = raw.split('/').filter(Boolean);
        const name = parts.shift() || 'overview';
        return { name, param: parts.length ? decodeURIComponent(parts.join('/')) : null };
    }

    function setPage(title, subtitle, actions) {
        $('page-title').textContent = title;
        $('page-subtitle').textContent = subtitle || '';
        const box = clear($('topbar-actions'));
        for (const action of actions || []) box.append(action);
    }

    function action(label, kind, onClick, iconName, title) {
        return h(
            'button',
            { class: `btn btn-${kind || 'secondary'}`, type: 'button', onclick: onClick, title: title || label, 'aria-label': label },
            iconName ? icon(iconName) : null,
            h('span', null, label)
        );
    }

    function setActiveNav(name) {
        for (const item of document.querySelectorAll('.nav-item[data-nav]')) {
            const active = item.dataset.nav === name || (name === 'servers' && item.dataset.nav === 'servers');
            item.classList.toggle('active', active);
            if (active) item.setAttribute('aria-current', 'page');
            else item.removeAttribute('aria-current');
        }
    }

    function viewEmpty(title, text, actions) {
        return h(
            'div',
            { class: 'empty' },
            icon('folder'),
            h('h2', null, title),
            h('p', null, text),
            actions ? h('div', { class: 'empty-actions' }, actions) : null
        );
    }

    function banner(text, kind) {
        return h(
            'div',
            { class: `banner${kind === 'error' ? ' error' : ''}` },
            icon(kind === 'error' ? 'alert' : 'warning'),
            h('div', null, text)
        );
    }

    function showToast(text) {
        const node = $('toast');
        node.textContent = text;
        node.classList.remove('hidden');
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => node.classList.add('hidden'), 5000);
        $('live').textContent = text;
    }

    function showModal(options) {
        state.lastFocus = document.activeElement;
        state.modalOpen = true;
        $('modal-title').textContent = options.title || 'Внимание';
        const body = clear($('modal-body'));
        if (typeof options.body === 'string') body.append(h('p', null, options.body));
        else if (options.body) body.append(options.body);
        const actions = clear($('modal-actions'));
        for (const item of options.actions || []) {
            const button = h(
                'button',
                {
                    class: `btn btn-${item.kind || 'secondary'}`,
                    type: 'button',
                    onclick: () => {
                        if (item.close !== false) closeModal();
                        if (item.onClick) item.onClick();
                    }
                },
                item.label
            );
            actions.append(button);
        }
        $('modal').classList.remove('hidden');
        const focusable = $('modal').querySelector('button, input, textarea, select, a[href]');
        if (focusable) focusable.focus();
    }

    function closeModal() {
        state.modalOpen = false;
        $('modal').classList.add('hidden');
        if (state.lastFocus && typeof state.lastFocus.focus === 'function') state.lastFocus.focus();
    }

    function showConflict(reload, overwrite) {
        showModal({
            title: 'Файл изменён снаружи',
            body: 'Файл изменился после открытия. Перезагрузите каталог, чтобы не потерять чужие правки, или осознанно перезапишите его.',
            actions: [
                { label: 'Перезагрузить', onClick: reload },
                { label: 'Перезаписать', kind: 'primary', onClick: overwrite }
            ]
        });
    }

    function trapFocusIn(container, event) {
        if (event.key !== 'Tab') return;
        const nodes = Array.from(
            container.querySelectorAll('button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])')
        ).filter((node) => !node.disabled && node.offsetParent !== null);
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    function trapFocus(event) {
        if (event.key !== 'Tab' || !state.modalOpen) return;
        trapFocusIn($('modal'), event);
    }

    /* ---------- загрузка каталога ---------- */

    function rootFromLastPath(path) {
        return String(path || '').replace(/[\\/]servers[\\/]inventory\.(md|yaml)$/i, '');
    }

    async function boot() {
        initTheme();
        bindEvents();
        state.route = parseHash();
        if (window.OpsFixture) {
            state.adapter = window.OpsFixture.adapter;
            state.mode = 'native';
            await loadNative('fixture');
            document.body.dataset.appReady = '1';
            return;
        }
        if (native) {
            state.adapter = native;
            state.mode = 'native';
            try {
                const info = await native.init();
                const config = (info && info.config) || {};
                if (config.lastRoot) {
                    await loadNative(config.lastRoot);
                } else if (config.lastPath) {
                    await loadNative(rootFromLastPath(config.lastPath));
                } else {
                    renderRoute();
                }
            } catch (error) {
                showToast(`Не удалось загрузить настройки: ${error && error.message ? error.message : error}`);
                renderRoute();
            }
        } else if (browser) {
            state.adapter = browser;
            state.mode = 'browser';
            renderRoute();
        } else {
            state.mode = 'none';
            renderRoute();
        }
        document.body.dataset.appReady = '1';
    }

    async function openCatalog() {
        if (native) {
            try {
                const picked = await native.pickCatalog();
                if (picked) await loadNative(picked);
            } catch (error) {
                showToast(`Не удалось открыть каталог: ${error && error.message ? error.message : error}`);
            }
            return;
        }
        if (browser) {
            try {
                const picked = await browser.pickCatalog();
                if (picked) await loadBrowser(picked);
            } catch (error) {
                showToast(`Не удалось открыть каталог: ${error && error.message ? error.message : error}`);
            }
            return;
        }
        await pickSingleFile();
    }

    async function loadNative(root) {
        if (!root) return false;
        const scan = await state.adapter.scanCatalog(root);
        if (!scan || scan.ok === false) {
            showToast(scan && scan.message ? scan.message : 'Не удалось прочитать каталог');
            return false;
        }
        state.root = scan.root;
        state.rootLabel = scan.name || scan.root;
        state.scan = scan;
        await loadFiles(scan);
        try {
            await state.adapter.setConfig({ lastRoot: scan.root });
        } catch {
            /* не критично */
        }
        await afterCatalogLoaded();
        return true;
    }

    async function loadBrowser(handle) {
        if (!handle) return false;
        const scan = await state.adapter.scanCatalog(handle);
        if (!scan || scan.ok === false) {
            showToast(scan && scan.message ? scan.message : 'Не удалось прочитать каталог');
            return false;
        }
        state.root = handle;
        state.rootLabel = scan.name || handle.name;
        state.scan = scan;
        await loadFiles(scan);
        await afterCatalogLoaded();
        return true;
    }

    async function loadFiles(scan) {
        state.files = {};
        state.hashes = {};
        state.mods = {};
        for (const file of scan.files || []) {
            const result = await state.adapter.readCatalogFile(state.root, file.rel);
            if (result && result.ok) {
                state.files[file.rel] = result.text;
                state.hashes[file.rel] = result.hash;
                state.mods[file.rel] = result.modified || file.modified || 0;
            }
        }
        const text = state.files[INVENTORY_REL] || '';
        state.inventory = text ? Yaml.parse(text) : null;
        state.checks = Checks.runChecks({ files: state.files, scripts: (scan.scripts || []).map((item) => item.replace(/\\/g, '/')) });
        state.inventoryBackups = [];
        try {
            const backups = await state.adapter.listCatalogBackups(state.root, INVENTORY_REL);
            if (backups && backups.ok) state.inventoryBackups = backups.backups || [];
        } catch {
            /* бэкапы не критичны для загрузки */
        }
    }

    async function afterCatalogLoaded() {
        state.editing = null;
        state.docEditing = null;
        updateShell();
        renderRoute();
    }

    async function reloadCatalog() {
        if (!state.root) {
            renderRoute();
            return;
        }
        if (state.mode === 'native') await loadNative(state.root);
        else if (state.mode === 'browser') await loadBrowser(state.root);
    }

    async function pickSingleFile() {
        if (browser) {
            try {
                const picked = await browser.pickInventoryFile();
                if (picked) {
                    const result = await browser.readInventoryFile(picked.handle);
                    if (result.ok) {
                        applySingleFile(result.text, result.hash, picked.name, picked.handle);
                        return;
                    }
                }
            } catch (error) {
                if (error && error.name === 'AbortError') return;
            }
        }
        $('file-input').click();
    }

    async function handleFileInput(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        const text = await file.text();
        applySingleFile(text, await hashText(text), file.name, null);
    }

    function applySingleFile(text, hash, name, handle) {
        state.mode = 'file';
        state.fileHandle = handle;
        state.fileName = name || 'inventory.yaml';
        state.fileHash = hash;
        state.root = null;
        state.scan = null;
        state.files = { [INVENTORY_REL]: text };
        state.hashes = { [INVENTORY_REL]: hash };
        state.inventory = Yaml.parse(text);
        state.checks = Checks.runChecks({ files: state.files, scripts: [] });
        updateShell();
        renderRoute();
        showToast(`Открыт файл: ${state.fileName}`);
    }

    async function hashText(text) {
        if (window.OpsBrowser) return window.OpsBrowser.hashText(text);
        let hash = 0;
        for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
        return String(hash);
    }

    function updateShell() {
        const servers = state.inventory ? state.inventory.servers.length : 0;
        const files = (state.scan && state.scan.files) || [];
        const playbooks = files.filter((file) => file.kind === 'playbook').length;
        const templates = files.filter((file) => file.kind === 'template').length;
        $('nav-servers').textContent = servers ? String(servers) : '';
        $('nav-playbooks').textContent = playbooks ? String(playbooks) : '';
        $('nav-templates').textContent = templates ? String(templates) : '';
        $('nav-checks').textContent = state.checks.summary.errors ? String(state.checks.summary.errors) : '';
        $('catalog-name').textContent = state.rootLabel || state.fileName || 'не открыт';
        const dot = $('catalog-dot');
        dot.className = 'catalog-dot';
        if (state.inventory && state.inventory.issues.length === 0) dot.classList.add('ok');
        else if (state.root || state.fileName) dot.classList.add('bad');
    }

    /* ---------- сохранение ---------- */

    async function persistInventory(text, options = {}) {
        const rel = INVENTORY_REL;
        if (state.mode === 'file') {
            if (!state.fileHandle) {
                downloadText(text, state.fileName || 'inventory.yaml');
                state.files[rel] = text;
                state.inventory = Yaml.parse(text);
                state.checks = Checks.runChecks({ files: state.files, scripts: [] });
                updateShell();
                showToast('Файл скачан: проверьте папку загрузок');
                if (options.onSuccess) options.onSuccess();
                renderRoute();
                return true;
            }
            const result = await browser.writeInventoryFile(state.fileHandle, text, state.fileHash, Boolean(options.force));
            if (result.ok) {
                state.fileHash = result.hash;
                state.files[rel] = text;
                state.hashes[rel] = result.hash;
                state.inventory = Yaml.parse(text);
                state.checks = Checks.runChecks({ files: state.files, scripts: [] });
                updateShell();
                showToast('Сохранено');
                if (options.onSuccess) options.onSuccess();
                renderRoute();
                return true;
            }
            if (result.code === 'CONFLICT') {
                showConflict(reloadCatalog, () => persistInventory(text, Object.assign({}, options, { force: true })));
                return false;
            }
            showToast(result.message || 'Не удалось сохранить');
            return false;
        }
        if (!state.adapter || !state.root) {
            showToast('Сначала откройте каталог');
            return false;
        }
        const result = await state.adapter.writeCatalogFile({
            root: state.root,
            rel,
            text,
            expectedHash: state.hashes[rel],
            force: Boolean(options.force),
            create: Boolean(options.create)
        });
        if (result && result.ok) {
            state.files[rel] = text;
            state.hashes[rel] = result.hash;
            state.inventory = Yaml.parse(text);
            state.checks = Checks.runChecks({ files: state.files, scripts: (state.scan && state.scan.scripts) || [] });
            if (state.scan) {
                const file = state.scan.files.find((item) => item.rel === rel);
                if (file) {
                    file.bytes = new Blob([text]).size;
                    file.modified = Math.floor(Date.now() / 1000);
                    if (state.inventory && state.inventory.servers.length) file.title = 'Реестр серверов';
                }
            }
            updateShell();
            showToast(result.backupPath ? `Сохранено. Копия: ${String(result.backupPath).split(/[\\/]/).slice(-1)}` : 'Сохранено');
            if (options.onSuccess) options.onSuccess();
            renderRoute();
            return true;
        }
        if (result && result.code === 'CONFLICT') {
            showConflict(reloadCatalog, () => persistInventory(text, Object.assign({}, options, { force: true })));
            return false;
        }
        showToast((result && result.message) || 'Не удалось сохранить');
        return false;
    }

    async function persistDoc(rel, text, options = {}) {
        if (!state.adapter || !state.root) {
            showToast('Сначала откройте каталог');
            return false;
        }
        const result = await state.adapter.writeCatalogFile({
            root: state.root,
            rel,
            text,
            expectedHash: state.hashes[rel],
            force: Boolean(options.force)
        });
        if (result && result.ok) {
            state.files[rel] = text;
            state.hashes[rel] = result.hash;
            state.mods[rel] = Math.floor(Date.now() / 1000);
            state.checks = Checks.runChecks({ files: state.files, scripts: (state.scan && state.scan.scripts) || [] });
            updateShell();
            showToast(result.backupPath ? `Сохранено. Копия: ${String(result.backupPath).split(/[\\/]/).slice(-1)}` : 'Сохранено');
            if (options.onSuccess) options.onSuccess();
            renderRoute();
            return true;
        }
        if (result && result.code === 'CONFLICT') {
            showConflict(reloadCatalog, () => persistDoc(rel, text, Object.assign({}, options, { force: true })));
            return false;
        }
        showToast((result && result.message) || 'Не удалось сохранить');
        return false;
    }

    function downloadText(text, name) {
        const blob = new Blob([text], { type: 'application/yaml' });
        const url = URL.createObjectURL(blob);
        const link = h('a', { href: url, download: name });
        link.click();
        URL.revokeObjectURL(url);
    }

    /* ---------- маршруты ---------- */

    function renderRoute() {
        state.route = parseHash();
        setActiveNav(state.route.name);
        $('view').scrollTop = 0;
        if (!state.root && state.mode !== 'file' && state.route.name !== 'settings') {
            syncServerDrawer();
            renderOnboarding();
            return;
        }
        switch (state.route.name) {
            case 'overview':
                renderOverview();
                break;
            case 'servers':
                renderServers();
                return;
            case 'playbooks':
                renderDocs('playbook', state.route.param, 'Плейбуки');
                break;
            case 'templates':
                renderDocs('template', state.route.param, 'Шаблоны');
                break;
            case 'instructions':
                renderDocs('instructions', state.route.param || 'RULES.md', 'Инструкции');
                break;
            case 'checks':
                renderChecks();
                break;
            case 'history':
                renderHistory();
                break;
            case 'settings':
                renderSettings();
                break;
            default:
                renderOverview();
        }
        syncServerDrawer();
    }

    function renderOnboarding() {
        setPage(
            'Каталог не открыт',
            'Выберите папку ops-agent с servers/inventory.yaml',
            [action('Открыть каталог', 'primary', openCatalog, 'folder')]
        );
        const actions = [];
        if (state.mode === 'browser') actions.push(action('Открыть inventory.yaml', 'secondary', pickSingleFile, 'template'));
        if (state.mode === 'none') {
            actions.push(action('Выбрать файл', 'secondary', () => $('file-input').click(), 'template'));
        }
        const body = viewEmpty(
            'Откройте каталог',
            state.mode === 'native'
                ? 'Приложение прочитает реестр, плейбуки, шаблоны и инструкции. Файлы не покидают компьютер.'
                : 'В браузере можно открыть весь каталог или один inventory.yaml. Настольная версия умеет больше.',
            actions
        );
        clear($('view')).append(h('div', { class: 'view-inner' }, body));
    }

    /* ---------- обзор ---------- */

    function serverTodoCount(server) {
        return Yaml.todoCount(server);
    }

    function renderOverview() {
        const servers = state.inventory ? state.inventory.servers : [];
        const totalFields = servers.length * FIELDS.length;
        const filled = servers.reduce((sum, server) => sum + Yaml.filledCount(server), 0);
        const percent = totalFields ? Math.round((filled / totalFields) * 100) : 0;
        const todos = servers.reduce((sum, server) => sum + serverTodoCount(server), 0);
        const playbooks = ((state.scan && state.scan.files) || []).filter((file) => file.kind === 'playbook').length;
        const templates = ((state.scan && state.scan.files) || []).filter((file) => file.kind === 'template').length;
        setPage('Обзор', state.rootLabel || state.fileName || 'каталог', [
            action('Проверить', 'secondary', () => routeHash('#/checks'), 'checks'),
            action('Добавить сервер', 'primary', () => routeHash('#/servers/new'), 'plus')
        ]);
        const inner = h('div', { class: 'view-inner' });
        if (state.inventory && state.inventory.issues.length) {
            inner.append(banner(`В реестре есть проблемы разбора (${state.inventory.issues.length}). Откройте «Проверки».`, 'error'));
        }
        if (!state.inventory) {
            inner.append(
                viewEmpty(
                    'Реестр не найден',
                    'В каталоге нет servers/inventory.yaml. Создайте его вручную или перенесите старый Markdown.',
                    [action('Открыть каталог', 'primary', openCatalog, 'folder')]
                )
            );
            clear($('view')).append(inner);
            return;
        }
        const stats = h(
            'div',
            { class: 'stat-grid' },
            stat('Серверы', String(servers.length), `${plural(servers.length, 'запись', 'записи', 'записей')} в реестре`, 'server'),
            stat('Заполнено', `${percent}%`, `${filled} из ${totalFields} полей`, 'checks'),
            stat('TODO', String(todos), `${plural(todos, 'поле', 'поля', 'полей')} ждут ответа`, 'warning'),
            stat('Плейбуки', String(playbooks), `${templates} ${plural(templates, 'шаблон', 'шаблона', 'шаблонов')}`, 'playbook')
        );
        inner.append(stats);

        const readiness = h('section', { class: 'panel' });
        readiness.append(
            h(
                'header',
                { class: 'panel-head' },
                h('h2', null, 'Готовность серверов'),
                h('span', { class: 'badge' }, `${percent}%`)
            )
        );
        const readinessBody = h('div', { class: 'readiness-list' });
        const sorted = [...servers].sort((a, b) => serverTodoCount(b) - serverTodoCount(a));
        if (sorted.length === 0) {
            readinessBody.append(h('div', { class: 'panel-body muted' }, 'Серверов пока нет.'));
        }
        for (const server of sorted.slice(0, 8)) {
            const done = Yaml.filledCount(server);
            const pct = Math.round((done / FIELDS.length) * 100);
            const row = h(
                'div',
                { class: 'readiness-row' },
                h(
                    'div',
                    null,
                    h('div', { class: 'readiness-name' }, h('span', { class: 'mono' }, server.name), server.roles ? h('span', { class: 'muted small' }, server.roles.join(', ')) : null),
                    h(
                        'div',
                        { class: 'progress-cell' },
                        h('div', { class: `progress${pct < 50 ? ' warn' : ''}` }, h('span', { style: `width:${pct}%` })),
                        h('small', null, `${done}/${FIELDS.length}`)
                    )
                ),
                h('span', { class: `badge ${pct === 100 ? 'badge-ok' : 'badge-warn'}` }, pct === 100 ? 'готов' : `${serverTodoCount(server)} TODO`)
            );
            row.addEventListener('click', () => routeHash(`#/servers/${encodeURIComponent(server.name)}`));
            row.style.cursor = 'pointer';
            readinessBody.append(row);
        }
        readiness.append(readinessBody);

        const attention = h('section', { class: 'panel' });
        attention.append(
            h(
                'header',
                { class: 'panel-head' },
                h('h2', null, 'Требуют внимания'),
                h('span', { class: `badge ${state.checks.summary.errors ? 'badge-danger' : 'badge-ok'}` }, state.checks.summary.errors ? `${state.checks.summary.errors} ошибок` : 'ошибок нет')
            )
        );
        const attentionBody = h('div', { class: 'attention-list' });
        const issues = state.checks.issues.filter((item) => item.severity !== 'info').slice(0, 6);
        if (issues.length === 0) attentionBody.append(h('div', { class: 'panel-body muted' }, 'Ошибок и предупреждений нет.'));
        for (const issue of issues) {
            const row = h(
                'div',
                { class: `attention-row ${issue.severity}` },
                icon(severityIcon(issue.severity)),
                h('div', { class: 'attention-copy' }, h('strong', null, issue.message), h('small', null, `${issue.file}${issue.line ? `:${issue.line}` : ''}`))
            );
            row.addEventListener('click', () => openIssue(issue));
            row.style.cursor = 'pointer';
            attentionBody.append(row);
        }
        attention.append(attentionBody);
        if (issues.length === 0) attention.append(h('div', { class: 'quick-actions' }, action('Перепроверить', 'secondary', () => routeHash('#/checks'), 'refresh')));

        const roles = h('section', { class: 'panel' });
        roles.append(h('header', { class: 'panel-head' }, h('h2', null, 'Роли')));
        const counts = Object.fromEntries(ROLES.map((role) => [role, 0]));
        for (const server of servers) for (const role of server.roles || []) if (counts[role] !== undefined) counts[role] += 1;
        const totalRoles = Object.values(counts).reduce((sum, value) => sum + value, 0);
        const colors = ['var(--role-1)', 'var(--role-2)', 'var(--role-3)', 'var(--role-4)', 'var(--role-5)'];
        const bar = h('div', { class: 'role-bar' });
        ROLES.forEach((role, index) => {
            if (!counts[role]) return;
            bar.append(h('span', { style: `width:${(counts[role] / totalRoles) * 100}%;background:${colors[index]}` }));
        });
        const legend = h('div', { class: 'role-legend' });
        ROLES.forEach((role, index) => {
            legend.append(h('span', null, h('i', { style: `background:${colors[index]}` }), `${role} · ${counts[role]}`));
        });
        roles.append(
            h(
                'div',
                { class: 'panel-body' },
                totalRoles ? bar : h('div', { class: 'muted small' }, 'Роли пока не заданы.'),
                legend
            )
        );

        const recent = h('section', { class: 'panel' });
        recent.append(h('header', { class: 'panel-head' }, h('h2', null, 'Последние изменения'), h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => routeHash('#/history') }, 'История')));
        const recentBody = h('div', { class: 'recent-list' });
        const items = state.inventoryBackups.length
            ? state.inventoryBackups.slice(0, 5).map((backup) => ({
                  title: backup.name,
                  meta: formatDate(backup.modified),
                  href: '#/history'
              }))
            : ((state.scan && state.scan.files) || [])
                  .slice()
                  .sort((a, b) => (b.modified || 0) - (a.modified || 0))
                  .slice(0, 5)
                  .map((file) => ({ title: file.title || file.rel, meta: `${kindLabel(file.kind)} · ${formatDate(file.modified)}`, href: hrefForFile(file) }));
        if (items.length === 0) recentBody.append(h('div', { class: 'panel-body muted' }, 'Изменений пока нет.'));
        for (const item of items) {
            const row = h('div', { class: 'recent-row' }, h('span', null, item.title), h('span', null, item.meta));
            row.addEventListener('click', () => routeHash(item.href));
            row.style.cursor = 'pointer';
            recentBody.append(row);
        }
        recent.append(recentBody);

        inner.append(
            h(
                'div',
                { class: 'overview-grid' },
                h('div', { class: 'overview-stack' }, readiness),
                h('div', { class: 'overview-stack' }, roles, recent)
            ),
            attention
        );
        inner.append(
            h(
                'div',
                { class: 'panel quick-actions' },
                action('Добавить сервер', 'primary', () => routeHash('#/servers/new'), 'plus'),
                action('Открыть инструкции', 'secondary', () => routeHash('#/instructions'), 'instructions'),
                action('Проверить каталог', 'secondary', () => routeHash('#/checks'), 'checks'),
                h('span', { class: 'quick-hint' }, 'Ctrl K — все разделы')
            )
        );
        clear($('view')).append(inner);
    }

    function stat(label, value, note, iconName) {
        return h(
            'div',
            { class: 'stat' },
            h(
                'div',
                { class: 'stat-head' },
                h('div', { class: 'stat-label' }, label),
                iconName ? h('span', { class: 'stat-icon', 'aria-hidden': 'true' }, icon(iconName)) : null
            ),
            h('div', { class: 'stat-value' }, value),
            h('div', { class: 'stat-note' }, note)
        );
    }

    function hrefForFile(file) {
        if (file.kind === 'inventory') return '#/servers';
        if (file.kind === 'playbook') return `#/playbooks/${encodeURIComponent(file.rel)}`;
        if (file.kind === 'template') return `#/templates/${encodeURIComponent(file.rel)}`;
        if (file.kind === 'instructions') return `#/instructions/${encodeURIComponent(file.rel)}`;
        return '#/overview';
    }

    function openIssue(issue) {
        if (issue.target && issue.target.kind === 'server') {
            routeHash(`#/servers/${encodeURIComponent(issue.target.name)}`);
            return;
        }
        if (issue.target && issue.target.rel) {
            routeHash(hrefForFile({ rel: issue.target.rel, kind: issue.target.rel.startsWith('playbooks/') ? 'playbook' : issue.target.rel.startsWith('templates/') ? 'template' : 'instructions' }));
            return;
        }
        if (issue.file === INVENTORY_REL) routeHash('#/servers');
        else if (issue.file.startsWith('playbooks/')) routeHash(`#/playbooks/${encodeURIComponent(issue.file)}`);
        else if (issue.file.startsWith('templates/')) routeHash(`#/templates/${encodeURIComponent(issue.file)}`);
        else if (issue.file.endsWith('.md')) routeHash(`#/instructions/${encodeURIComponent(issue.file)}`);
    }

    /* ---------- серверы ---------- */

    function findServer(name) {
        if (!state.inventory) return null;
        return state.inventory.servers.find((server) => server.name === name) || null;
    }

    function filteredServers() {
        const query = state.serverQuery.trim().toLowerCase();
        return (state.inventory ? state.inventory.servers : []).filter((server) => {
            if (state.serverFilterTodo && serverTodoCount(server) === 0) return false;
            if (!query) return true;
            const haystack = [server.name, ...(server.roles || []), server.fields.os, server.fields.fqdn]
                .map((value) => stripTicks(value).toLowerCase())
                .join(' ');
            return haystack.includes(query);
        });
    }

    function renderServers() {
        const servers = state.inventory ? state.inventory.servers : [];
        setPage('Серверы', `${servers.length} ${plural(servers.length, 'сервер', 'сервера', 'серверов')}`, [
            action('YAML', 'ghost', openInventorySource, 'template'),
            action('Добавить сервер', 'primary', () => routeHash('#/servers/new'), 'plus')
        ]);
        const inner = h('div', { class: 'view-inner' });
        if (state.mode === 'file') {
            inner.append(banner('Открыт один файл. Плейбуки, шаблоны и инструкции доступны только в режиме каталога.', 'warning'));
        }
        if (state.inventory && state.inventory.issues.length) {
            inner.append(banner(`Реестр разобран с проблемами (${state.inventory.issues.length}). Сохранение из формы заблокировано до исправления.`, 'error'));
        }
        const toolbar = h(
            'div',
            { class: 'toolbar' },
            h(
                'div',
                { class: 'search-box' },
                icon('search'),
                h('input', {
                    class: 'input',
                    id: 'server-search',
                    type: 'search',
                    placeholder: 'Поиск: имя, роль, ОС',
                    value: state.serverQuery,
                    oninput: (event) => {
                        state.serverQuery = event.target.value;
                        renderServerList();
                    }
                })
            ),
            h(
                'button',
                {
                    class: 'chip chip-button',
                    type: 'button',
                    'aria-pressed': state.serverFilterTodo ? 'true' : 'false',
                    onclick: () => {
                        state.serverFilterTodo = !state.serverFilterTodo;
                        renderServers();
                    }
                },
                state.serverFilterTodo ? 'Только с TODO' : 'Все серверы'
            )
        );
        inner.append(toolbar);
        const listPanel = h('section', { class: 'panel list-panel' });
        listPanel.append(h('div', { class: 'list-rows', id: 'server-list' }));
        inner.append(listPanel);
        clear($('view')).append(inner);
        renderServerList();
        syncServerDrawer();
    }

    function renderServerList() {
        const list = $('server-list');
        if (!list) return;
        clear(list);
        const visible = filteredServers();
        if (visible.length === 0) {
            list.append(h('div', { class: 'panel-body muted' }, state.inventory && state.inventory.servers.length ? 'Ничего не найдено.' : 'Серверов пока нет.'));
            return;
        }
        for (const server of visible) {
            const todos = serverTodoCount(server);
            const active = state.route.name === 'servers' && state.route.param === server.name;
            const done = Yaml.filledCount(server);
            const pct = Math.round((done / FIELDS.length) * 100);
            const roleChips = h('span', { class: 'role-chips' });
            for (const role of server.roles || []) roleChips.append(h('span', { class: 'badge badge-accent' }, role));
            const row = h(
                'button',
                {
                    class: `list-row server-row${active ? ' active' : ''}`,
                    type: 'button',
                    'data-server': server.name,
                    onclick: () => openServer(server.name)
                },
                h(
                    'div',
                    { class: 'list-row-main' },
                    h(
                        'div',
                        { class: 'list-row-title' },
                        h('span', { class: 'truncate' }, server.name),
                        todos === 0 ? h('span', { class: 'badge badge-ok' }, 'готов') : h('span', { class: 'badge badge-warn' }, `${todos} TODO`)
                    ),
                    h(
                        'div',
                        { class: 'list-row-meta' },
                        roleChips,
                        server.roles && server.roles.length ? null : h('span', { class: 'muted' }, 'роли не заданы'),
                        h('span', { class: 'row-sep', 'aria-hidden': 'true' }, '·'),
                        h('span', { class: 'truncate' }, stripTicks(server.fields.os) || 'ОС не задана')
                    )
                ),
                h(
                    'span',
                    { class: 'list-row-side' },
                    h('div', { class: `progress${pct < 50 ? ' warn' : ''}` }, h('span', { style: `width:${pct}%` })),
                    h('small', null, `${done}/${FIELDS.length}`)
                ),
                icon('chevron')
            );
            list.append(row);
        }
    }

    function ensureEditing(param) {
        const key = param || 'new';
        if (state.editing && state.editing.key === key) return state.editing;
        if (key === 'new') {
            const server = emptyServer();
            server.name = '';
            state.editing = { key, originalName: null, isNew: true, server };
            return state.editing;
        }
        const source = findServer(key);
        if (!source) {
            state.editing = null;
            return null;
        }
        state.editing = { key, originalName: source.name, isNew: false, server: JSON.parse(JSON.stringify(source)) };
        return state.editing;
    }

    /** Открыть редактор сервера в боковой панели справа. */
    function openServer(name) {
        routeHash(`#/servers/${encodeURIComponent(name)}`);
    }

    function closeServerDrawer() {
        state.editing = null;
        state.lastFocus = null;
        syncServerDrawer();
        if (state.route.name === 'servers' && state.route.param) routeHash('#/servers');
    }

    function drawerIsOpen() {
        const drawer = $('server-drawer');
        return Boolean(drawer && !drawer.classList.contains('hidden'));
    }

    /** Привести панель в соответствие с текущим маршрутом. */
    function syncServerDrawer() {
        const drawer = $('server-drawer');
        if (!drawer) return;
        const param = state.route.name === 'servers' ? state.route.param : null;
        if (!param) {
            if (!drawer.classList.contains('hidden')) {
                drawer.classList.add('hidden');
                drawer.removeAttribute('data-open');
                document.body.classList.remove('drawer-open');
                if (state.lastFocus && typeof state.lastFocus.focus === 'function') state.lastFocus.focus();
                state.lastFocus = null;
            }
            return;
        }
        const wasOpen = !drawer.classList.contains('hidden');
        if (!wasOpen) {
            state.lastFocus = document.activeElement;
            drawer.classList.remove('hidden');
            document.body.classList.add('drawer-open');
        }
        drawer.setAttribute('data-open', '1');
        renderEditorPanel();
        if (!wasOpen) {
            const first = drawer.querySelector('.drawer-body button, .drawer-body input, .drawer-body textarea, .drawer-body select, .drawer-head button');
            const target = drawer.querySelector('#f-name') || first;
            if (target && typeof target.focus === 'function') target.focus();
        }
    }

    function renderEditorPanel() {
        const panel = $('server-editor');
        if (!panel) return;
        clear(panel);
        const param = state.route.param;
        if (!param) return;
        const editing = ensureEditing(param === 'new' ? null : param);
        if (!editing) {
            panel.append(viewEmpty('Сервер не найден', 'Возможно, запись переименовали или удалили.'));
            panel.append(h('div', { class: 'drawer-foot' }, h('button', { class: 'btn btn-secondary', type: 'button', onclick: closeServerDrawer }, 'Закрыть')));
            return;
        }
        const server = editing.server;
        const header = h(
            'header',
            { class: 'drawer-head' },
            h(
                'div',
                { class: 'drawer-title' },
                h('span', { class: 'eyebrow' }, editing.isNew ? 'Новый сервер' : `Правка ${INVENTORY_REL}`),
                h('h2', null, editing.isNew ? 'Новый сервер' : server.name || 'Без имени'),
                h('p', { class: 'subtitle' }, editing.isNew ? 'Заполните известное; пустое сохранится как TODO(user)' : stripTicks(server.fields.fqdn) || 'FQDN не задан')
            ),
            h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Закрыть', title: 'Закрыть (Esc)', onclick: closeServerDrawer }, icon('x'))
        );
        panel.append(header);
        const body = h('div', { class: 'drawer-body' });
        const form = h('div', { class: 'form-grid' });
        const nameField = h(
            'div',
            { class: 'field field-wide' },
            h('label', { class: 'field-label', for: 'f-name' }, 'Имя сервера (идентификатор)'),
            h('input', {
                class: 'input',
                id: 'f-name',
                name: 'name',
                spellcheck: 'false',
                autocomplete: 'off',
                value: server.name,
                placeholder: 'srv-pd-tst-dca',
                oninput: (event) => {
                    server.name = event.target.value;
                    const title = panel.querySelector('.drawer-title h2');
                    if (title) title.textContent = server.name || 'Без имени';
                }
            }),
            h('div', { class: 'field-hint' }, 'Используется в run-remote.ps1 как -Server. Латиница, цифры, точка, дефис, подчёркивание.'),
            h('div', { class: 'field-error', id: 'e-name', 'data-field': 'name' })
        );
        form.append(nameField);
        form.append(
            h(
                'div',
                { class: 'form-note field-wide' },
                'Пустые поля сохранятся как ',
                h('code', null, 'TODO(user)'),
                ' — так в реестре помечается неизвестное. Примеры в полях не подставляются, кроме стандартных путей логов.'
            )
        );
        for (const group of GROUPS) {
            const groupFields = FIELDS.filter((field) => field.group === group.key);
            if (groupFields.length === 0) continue;
            const roleGated = groupFields.some((field) => Array.isArray(field.requiresRoles) && field.requiresRoles.length);
            const section = h(
                'div',
                { class: 'form-section field-wide', dataset: { group: group.key } },
                h('div', { class: 'form-section-title' }, group.title),
                group.description ? h('p', { class: 'form-section-desc' }, group.description) : null,
                roleGated ? h('p', { class: 'form-section-note', dataset: { roleNote: group.key } }) : null
            );
            form.append(section);
            for (const field of groupFields) {
                const row = fieldRow(field, editing);
                row.dataset.fieldGroup = field.group;
                row.dataset.fieldKey = field.key;
                if (Array.isArray(field.requiresRoles) && field.requiresRoles.length) {
                    row.dataset.requiresRoles = field.requiresRoles.join(' ');
                }
                form.append(row);
            }
        }
        body.append(form);
        body.append(h('div', { class: 'form-errors', id: 'form-errors' }));
        panel.append(body);
        const foot = h(
            'footer',
            { class: 'drawer-foot' },
            h(
                'div',
                { class: 'row' },
                editing.isNew
                    ? null
                    : h('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: () => confirmDeleteServer(editing) }, icon('trash'), h('span', null, 'Удалить')),
                h('span', { class: 'form-status', id: 'form-status' }, `${Yaml.todoCount(server)} TODO`)
            ),
            h(
                'div',
                { class: 'row' },
                h('button', { class: 'btn btn-secondary', type: 'button', onclick: closeServerDrawer }, 'Отмена'),
                h('button', { class: 'btn btn-primary', type: 'button', onclick: saveServerForm }, icon('save'), h('span', null, 'Сохранить'))
            )
        );
        panel.append(foot);
        syncRoleVisibility();
    }

    /**
     * Показать/скрыть поля и группы по ролям. Скрытие — только визуальное:
     * значение остаётся в server.fields и пишется в YAML как есть.
     */
    function syncRoleVisibility() {
        const editing = state.editing;
        if (!editing) return;
        const roles = editing.server.roles;
        const roleList = Array.isArray(roles) ? roles.filter(Boolean) : [];
        for (const row of document.querySelectorAll('#server-editor [data-requires-roles]')) {
            const allowed = row.dataset.requiresRoles.split(' ').filter(Boolean);
            const visible = roleList.length === 0 || allowed.some((role) => roleList.includes(role));
            row.hidden = !visible;
        }
        for (const section of document.querySelectorAll('#server-editor .form-section[data-group]')) {
            const rows = [...section.parentNode.querySelectorAll(`[data-field-group="${section.dataset.group}"]`)];
            const anyVisible = rows.some((row) => !row.hidden);
            section.hidden = rows.length > 0 && !anyVisible;
            const note = section.querySelector('[data-role-note]');
            if (note) {
                const groupFields = FIELDS.filter((field) => field.group === section.dataset.group && field.requiresRoles);
                const roleWords = [...new Set(groupFields.flatMap((field) => field.requiresRoles))];
                note.textContent = `Видно у серверов с ролью ${roleWords.join(', ')}. Скрытые значения остаются в YAML.`;
                note.hidden = false;
            }
        }
        const status = $('form-status');
        if (status) status.textContent = `${Yaml.todoCount(editing.server)} TODO`;
        const summary = document.querySelector('[data-role-summary]');
        if (summary) {
            const hidden = [...document.querySelectorAll('#server-editor [data-requires-roles]')].filter((row) => row.hidden);
            clear(summary);
            if (roleList.length === 0) {
                summary.append(h('span', { class: 'role-gate-hint' }, 'Пока роли не выбраны, показаны все поля.'));
            } else if (hidden.length) {
                const titles = [...new Set(hidden.map((row) => FIELDS.find((field) => field.key === row.dataset.fieldKey)?.label).filter(Boolean))];
                summary.append(h('span', { class: 'role-gate-hint' }, `Скрыто по ролям: ${titles.slice(0, 3).join(', ')}${titles.length > 3 ? ' и другие' : ''}`));
            } else {
                summary.append(h('span', { class: 'role-gate-hint' }, 'Все поля доступны для выбранных ролей.'));
            }
        }
    }

    function fieldRow(field, editing) {
        const server = editing.server;
        const value = field.kind === 'logs' ? normalizeLogs(server.fields[field.key]) : field.kind === 'roles' ? server.roles : server.fields[field.key];
        const unknown =
            field.kind === 'roles'
                ? !Array.isArray(value) || value.length === 0
                : field.kind === 'logs'
                  ? false
                  : isUnknownValue(value);
        const wrapper = h('div', { class: `field${field.wide ? ' field-wide' : ''}` });
        const error = h('div', { class: 'field-error', 'data-field': field.key });
        const label = h('label', { class: 'field-label', for: `f-${field.key}` }, field.label);
        if (field.kind === 'radio' || field.kind === 'version' || field.kind === 'logs') label.removeAttribute('for');
        const hintText = field.hint || (unknown ? 'Не заполнено — сохранится как TODO(user)' : '');
        const hintNode = hintText ? h('div', { class: 'field-hint' }, hintText) : null;

        if (field.kind === 'roles') {
            const chips = h('div', { class: 'chips' });
            const renderChips = () => {
                clear(chips);
                for (const role of ROLES) {
                    const selected = Array.isArray(server.roles) && server.roles.includes(role);
                    chips.append(
                        h(
                            'button',
                            {
                                class: 'chip chip-button',
                                type: 'button',
                                'aria-pressed': selected ? 'true' : 'false',
                                onclick: () => {
                                    const current = Array.isArray(server.roles) ? [...server.roles] : [];
                                    const index = current.indexOf(role);
                                    if (index === -1) current.push(role);
                                    else current.splice(index, 1);
                                    server.roles = current.length ? current : null;
                                    renderChips();
                                    syncRoleVisibility();
                                }
                            },
                            role
                        )
                    );
                }
            };
            renderChips();
            wrapper.append(label, h('div', { class: 'field-control' }, chips));
            wrapper.append(h('div', { class: 'field-hint' }, 'Можно выбрать несколько ролей. От ролей зависит, какие поля показываются.'));
            wrapper.append(h('div', { class: 'role-gate-summary', dataset: { roleSummary: '1' } }));
            wrapper.append(error);
            return wrapper;
        }

        if (field.kind === 'boolean' || field.kind === 'onoff') {
            const options = field.options || [];
            const seg = h('div', { class: `seg${field.kind === 'boolean' ? ' seg-yesno' : ''}`, role: 'group', 'aria-label': field.label });
            const setPressed = () => {
                const selected = stripTicks(server.fields[field.key]);
                for (const button of seg.querySelectorAll('button[data-value]')) {
                    const pressed = selected === button.dataset.value;
                    button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
                    // «да» у mod_php подсвечивается зелёным: в тёмной теме акцентная
                    // подложка не читалась, и выбранный ответ было не отличить.
                    button.classList.toggle('seg-yes', field.kind === 'boolean' && pressed && button.dataset.value === 'да');
                    button.classList.toggle('seg-no', field.kind === 'boolean' && pressed && button.dataset.value === 'нет');
                }
            };
            const setValue = (next) => {
                server.fields[field.key] = next;
                setPressed();
            };
            for (const option of options) {
                seg.append(
                    h(
                        'button',
                        {
                            type: 'button',
                            'data-value': option,
                            'aria-pressed': stripTicks(value) === option ? 'true' : 'false',
                            onclick: () => setValue(stripTicks(server.fields[field.key]) === option ? '' : option)
                        },
                        option
                    )
                );
            }
            setPressed();
            wrapper.append(label, h('div', { class: 'field-control' }, seg));
            if (hintNode) wrapper.append(hintNode);
            wrapper.append(error);
            return wrapper;
        }

        if (field.kind === 'radio') {
            const options = field.options || [];
            const current = stripTicks(server.fields[field.key]);
            const known = options.includes(current);
            const custom = h('input', {
                class: 'input',
                id: `f-${field.key}-other`,
                name: `${field.key}-other`,
                type: 'text',
                spellcheck: 'false',
                autocomplete: 'off',
                placeholder: 'Например, Astra Linux 1.7',
                value: !known && !isTodo(current) ? current : ''
            });
            const customWrap = h('div', { class: 'radio-other' }, custom);
            const grid = h('div', { class: 'radio-grid', role: 'radiogroup', 'aria-label': field.label });
            let otherMode = !known && current !== '' && !isTodo(current);
            const sync = () => {
                const selected = stripTicks(server.fields[field.key]);
                customWrap.hidden = !otherMode;
                for (const input of grid.querySelectorAll('input[type="radio"]')) {
                    const optionValue = input.dataset.value;
                    input.checked = otherMode ? optionValue === 'Другая' : selected === optionValue;
                }
            };
            for (const option of [...options, 'Другая']) {
                const input = h('input', {
                    type: 'radio',
                    name: `f-${field.key}`,
                    id:
                        option === 'Другая'
                            ? `f-${field.key}-other-radio`
                            : options.indexOf(option) === 0
                              ? `f-${field.key}`
                              : `f-${field.key}-${options.indexOf(option) + 1}`,
                    'data-value': option,
                    checked: option === 'Другая' ? otherMode : current === option
                });
                input.addEventListener('change', () => {
                    if (option === 'Другая') {
                        otherMode = true;
                        server.fields[field.key] = custom.value.trim();
                        custom.focus();
                    } else {
                        otherMode = false;
                        server.fields[field.key] = option;
                    }
                    sync();
                });
                grid.append(
                    h(
                        'label',
                        { class: `radio-card${option === 'Другая' ? ' radio-card-other' : ''}`, for: input.id },
                        input,
                        h('span', { class: 'radio-label' }, option)
                    )
                );
            }
            custom.addEventListener('input', () => {
                otherMode = true;
                server.fields[field.key] = custom.value;
                sync();
            });
            sync();
            wrapper.append(label, h('div', { class: 'field-control' }, grid, customWrap));
            if (hintNode) wrapper.append(hintNode);
            wrapper.append(error);
            return wrapper;
        }

        if (field.kind === 'logs-default') {
            // Радиопереключатель «По умолчанию / Другое». Стандартный путь BitrixVM
            // сразу стоит в инпуте и уходит в YAML; «Другое» открывает ручной ввод.
            const defaultPath = (field.options && field.options[0]) || field.default || field.example || '';
            const current = stripTicks(server.fields[field.key]);
            const custom = current !== '' && current !== defaultPath ? current : '';
            let otherMode = custom !== '';
            if (!otherMode) server.fields[field.key] = defaultPath;

            const defaultInput = h('input', {
                type: 'radio',
                name: `f-${field.key}`,
                id: `f-${field.key}`,
                'data-value': 'default',
                checked: !otherMode
            });
            const otherInput = h('input', {
                type: 'radio',
                name: `f-${field.key}`,
                id: `f-${field.key}-other-radio`,
                'data-value': 'other',
                checked: otherMode
            });
            const input = h('input', {
                class: 'input',
                id: `f-${field.key}-path`,
                name: field.key,
                type: 'text',
                spellcheck: 'false',
                autocomplete: 'off',
                placeholder: defaultPath,
                value: otherMode ? custom : defaultPath
            });
            const sync = () => {
                defaultInput.checked = !otherMode;
                otherInput.checked = otherMode;
                grid.classList.toggle('is-other', otherMode);
            };
            const grid = h(
                'div',
                { class: 'radio-grid radio-grid-two log-choice', role: 'radiogroup', 'aria-label': field.label },
                h('label', { class: 'radio-card', for: defaultInput.id }, defaultInput, h('span', { class: 'radio-label' }, 'По умолчанию')),
                h('label', { class: 'radio-card', for: otherInput.id }, otherInput, h('span', { class: 'radio-label' }, 'Другое'))
            );
            defaultInput.addEventListener('change', () => {
                otherMode = false;
                input.value = defaultPath;
                server.fields[field.key] = defaultPath;
                sync();
            });
            otherInput.addEventListener('change', () => {
                otherMode = true;
                if (input.value === defaultPath) input.value = '';
                server.fields[field.key] = input.value;
                sync();
                input.focus();
            });
            input.addEventListener('input', () => {
                // Ручной ввод сам переключает на «Другое», а возврат к стандартному пути — обратно
                const isDefault = input.value === defaultPath;
                if (isDefault !== !otherMode) {
                    otherMode = !isDefault;
                    sync();
                }
                server.fields[field.key] = input.value;
            });
            wrapper.append(
                label,
                h('div', { class: 'field-control' }, grid, input),
                h(
                    'div',
                    { class: 'field-hint' },
                    'Стандартный путь: ',
                    h('code', null, defaultPath),
                    '. Выберите «Другое», чтобы ввести свой.'
                )
            );
            wrapper.append(error);
            return wrapper;
        }

        if (field.kind === 'version') {
            const options = field.options || [];
            const current = stripTicks(server.fields[field.key]);
            const matched = options.find((option) => current === option || current.startsWith(`${option}.`));
            let selected = matched || '';
            const seg = h('div', { class: 'seg', role: 'group', 'aria-label': field.label });
            const note = h('div', { class: 'field-quiet' }, current && !options.includes(current) ? `В реестре: ${current}` : '');
            const setValue = (next) => {
                selected = next;
                server.fields[field.key] = next;
                for (const button of seg.querySelectorAll('button[data-value]')) {
                    button.setAttribute('aria-pressed', button.dataset.value === next ? 'true' : 'false');
                }
                note.textContent = '';
            };
            for (const option of options) {
                seg.append(
                    h(
                        'button',
                        {
                            type: 'button',
                            'data-value': option,
                            'aria-pressed': matched === option ? 'true' : 'false',
                            onclick: () => {
                                if (selected === option) return;
                                setValue(option);
                            }
                        },
                        option
                    )
                );
            }
            wrapper.append(label, h('div', { class: 'field-control' }, seg));
            if (hintNode) wrapper.append(hintNode);
            if (current && !options.includes(current)) wrapper.append(note);
            wrapper.append(error);
            return wrapper;
        }

        if (field.kind === 'logs') {
            const rows = normalizeLogs(server.fields[field.key]);
            const list = h('div', { class: 'logs-list', role: 'group', 'aria-label': field.label });
            const sync = () => {
                server.fields[field.key] = rows.map((item) => ({ label: item.label, path: item.path }));
            };
            const renderRows = () => {
                clear(list);
                if (rows.length === 0) {
                    list.append(h('div', { class: 'logs-empty' }, 'Дополнительных логов нет'));
                }
                rows.forEach((item, index) => {
                    const nameInput = h('input', {
                        class: 'input',
                        type: 'text',
                        spellcheck: 'false',
                        autocomplete: 'off',
                        placeholder: 'php-fpm',
                        value: item.label,
                        'aria-label': `Название дополнительного лога ${index + 1}`
                    });
                    const pathInput = h('input', {
                        class: 'input',
                        type: 'text',
                        spellcheck: 'false',
                        autocomplete: 'off',
                        placeholder: '/var/log/php-fpm/error.log',
                        value: item.path,
                        'aria-label': `Путь дополнительного лога ${index + 1}`
                    });
                    nameInput.addEventListener('input', () => {
                        item.label = nameInput.value;
                        sync();
                    });
                    pathInput.addEventListener('input', () => {
                        item.path = pathInput.value;
                        sync();
                    });
                    list.append(
                        h(
                            'div',
                            { class: 'log-row' },
                            nameInput,
                            pathInput,
                            h(
                                'button',
                                {
                                    class: 'icon-btn log-remove',
                                    type: 'button',
                                    'aria-label': 'Удалить лог',
                                    onclick: () => {
                                        rows.splice(index, 1);
                                        sync();
                                        renderRows();
                                    }
                                },
                                icon('trash')
                            )
                        )
                    );
                });
            };
            renderRows();
            const add = h(
                'button',
                {
                    class: 'btn btn-secondary btn-sm',
                    type: 'button',
                    onclick: () => {
                        rows.push({ label: '', path: '' });
                        sync();
                        renderRows();
                        const inputs = list.querySelectorAll('.log-row input');
                        if (inputs.length) inputs[inputs.length - 2].focus();
                    }
                },
                icon('plus'),
                h('span', null, 'Добавить лог')
            );
            wrapper.append(label, h('div', { class: 'field-control' }, list, add));
            if (hintNode) wrapper.append(hintNode);
            wrapper.append(error);
            return wrapper;
        }

        const placeholder = field.example || todoFor(field);
        const valueProp = unknown ? '' : value;
        const control =
            field.kind === 'textarea'
                ? h('textarea', { class: 'textarea', id: `f-${field.key}`, name: field.key, spellcheck: 'false', placeholder, value: valueProp })
                : h('input', {
                      class: 'input',
                      id: `f-${field.key}`,
                      name: field.key,
                      type: 'text',
                      spellcheck: 'false',
                      autocomplete: 'off',
                      inputmode: field.key === 'sshPort' ? 'numeric' : undefined,
                      placeholder,
                      value: valueProp
                  });
        control.addEventListener('input', () => {
            server.fields[field.key] = control.value;
        });
        const controlWrap = h('div', { class: 'field-control' });
        if (field.checkHost) {
            const checkButton = h('button', { class: 'btn btn-secondary btn-sm field-check-btn', type: 'button' }, 'Проверить');
            const status = h('div', { class: 'field-check-status', 'aria-live': 'polite' });
            controlWrap.append(h('div', { class: 'input-row' }, control, checkButton), status);
            attachHostCheck(field, server, wrapper, control, checkButton, status);
        } else {
            controlWrap.append(control);
        }
        wrapper.append(label, controlWrap);
        if (hintNode) wrapper.append(hintNode);
        wrapper.append(error);
        return wrapper;
    }

    function attachHostCheck(field, server, wrapper, input, button, status) {
        let request = 0;
        // Проверка — наблюдение, а не валидация: недоступный хост не блокирует
        // сохранение, поэтому неудача оформляется нейтрально, а не красной рамкой.
        const setStatus = (kind, text) => {
            wrapper.classList.remove('is-ok', 'is-bad', 'is-info', 'is-checking');
            if (kind) wrapper.classList.add(`is-${kind}`);
            status.className = `field-check-status${kind ? ` is-${kind}` : ''}`;
            clear(status);
            if (text) status.append(h('span', null, text));
            button.disabled = kind === 'checking';
        };
        const setNote = (kind, text, note) => {
            setStatus(kind, text);
            if (note) status.append(h('span', { class: 'field-check-note' }, ` — ${note}`));
        };
        const run = async () => {
            const host = stripTicks(server.fields[field.key]);
            if (host === '' || isTodo(host)) {
                setStatus('', 'Введите FQDN, чтобы проверить DNS и ping');
                return;
            }
            if (!state.adapter || typeof state.adapter.checkHost !== 'function') {
                setStatus('', 'Проверка доступна только в настольной версии');
                return;
            }
            const id = ++request;
            setStatus('checking', 'Проверяю DNS и ping…');
            let result;
            try {
                result = await Promise.race([
                    state.adapter.checkHost(host).catch((error) => ({ ok: false, message: String(error) })),
                    new Promise((resolve) =>
                        setTimeout(
                            () => resolve({ ok: false, code: 'TIMEOUT', message: 'Проверка не ответила за 5 секунд' }),
                            5000
                        )
                    )
                ]);
            } catch (error) {
                result = { ok: false, message: String(error) };
            }
            if (id !== request) return;
            if (!result || result.code === 'UNAVAILABLE') {
                setStatus('', 'Проверка доступна только в настольной версии');
                return;
            }
            if (!result.ok) {
                setNote('info', result.message || 'Проверка не удалась', 'это не мешает сохранению.');
                return;
            }
            const addresses = Array.isArray(result.addresses) ? result.addresses.join(', ') : '';
            if (!result.resolved) {
                setNote('info', result.error || 'Не удалось разрешить имя', 'это не мешает сохранению.');
                return;
            }
            if (!result.ping) {
                setNote(
                    'info',
                    `${addresses ? `${addresses} · ` : ''}${result.error || 'хост не ответил на ping'}`,
                    'ICMP часто закрыт сетью — сохранению не мешает.'
                );
                return;
            }
            setStatus('ok', `${addresses}${result.rttMs != null ? ` · ping ${result.rttMs} мс` : ' · ping прошёл'}`);
        };
        input.addEventListener('input', () => {
            request += 1;
            setStatus('', '');
        });
        input.addEventListener('blur', () => {
            run();
        });
        button.addEventListener('click', run);
    }

    async function saveServerForm() {
        const editing = state.editing;
        if (!editing || !state.inventory) return;
        const server = editing.server;
        server.name = String($('f-name').value || '').trim();
        const errors = Validate.validateServer(server, state.inventory.servers, editing.originalName || server.name);
        showFormErrors(errors);
        if (errors.length > 0) return;
        const doc = JSON.parse(JSON.stringify(state.inventory));
        if (editing.isNew) doc.servers.push(server);
        else {
            const index = doc.servers.findIndex((item) => item.name === editing.originalName);
            if (index >= 0) doc.servers[index] = server;
            else doc.servers.push(server);
        }
        const text = Yaml.serialize(doc);
        await persistInventory(text, {
            onSuccess: () => {
                state.editing = null;
                routeHash(`#/servers/${encodeURIComponent(server.name)}`);
            }
        });
    }

    function showFormErrors(errors) {
        for (const node of document.querySelectorAll('.field-error')) node.textContent = '';
        const formErrors = $('form-errors');
        if (formErrors) formErrors.textContent = '';
        for (const error of errors) {
            const node = document.querySelector(`.field-error[data-field="${error.field}"]`);
            if (node) node.textContent = error.message;
        }
        if (errors.length && formErrors) formErrors.textContent = 'Исправьте поля с ошибками.';
        const first = errors[0];
        if (first) {
            const control = document.querySelector(`[name="${first.field}"]`);
            if (control && typeof control.focus === 'function') control.focus();
        }
    }

    function confirmDeleteServer(editing) {
        showModal({
            title: `Удалить сервер ${editing.server.name}?`,
            body: 'Запись исчезнет из inventory.yaml. Прежняя версия файла останется в резервной копии.',
            actions: [
                { label: 'Отмена' },
                {
                    label: 'Удалить',
                    kind: 'danger',
                    onClick: async () => {
                        const doc = JSON.parse(JSON.stringify(state.inventory));
                        doc.servers = doc.servers.filter((server) => server.name !== editing.originalName);
                        const text = Yaml.serialize(doc);
                        await persistInventory(text, {
                            onSuccess: () => {
                                state.editing = null;
                                routeHash('#/servers');
                            }
                        });
                    }
                }
            ]
        });
    }

    function openInventorySource() {
        if (!state.inventory) {
            showToast('Реестр не открыт');
            return;
        }
        const textarea = h('textarea', { class: 'textarea textarea-code', id: 'yaml-source', spellcheck: 'false', value: state.files[INVENTORY_REL] || '' });
        const error = h('div', { class: 'form-errors' });
        showModal({
            title: 'YAML реестра',
            body: h('div', { class: 'stack' }, textarea, error),
            actions: [
                { label: 'Отмена' },
                {
                    label: 'Сохранить',
                    kind: 'primary',
                    close: false,
                    onClick: async () => {
                        const text = textarea.value;
                        const doc = Yaml.parse(text);
                        if (doc.issues.length || doc.duplicateNames.length) {
                            error.textContent = [
                                ...doc.issues.map((item) => `строка ${item.line}: ${item.message}`),
                                ...doc.duplicateNames.map((name) => `повторяется имя: ${name}`)
                            ].join('; ');
                            return;
                        }
                        const ok = await persistInventory(text, {
                            onSuccess: () => {
                                closeModal();
                                showToast('Реестр сохранён');
                            }
                        });
                        if (!ok) error.textContent = 'Не удалось сохранить. Проверьте сообщение.';
                    }
                }
            ]
        });
    }

    /* ---------- документы ---------- */

    function docFiles(kind) {
        return ((state.scan && state.scan.files) || []).filter((file) => file.kind === kind);
    }

    function renderDocs(kind, param, title) {
        const files = docFiles(kind);
        const all = files.filter((file) => !state.docSearch || (file.title || file.rel).toLowerCase().includes(state.docSearch.toLowerCase()));
        let rel = param;
        if (!rel && files.length) rel = files[0].rel;
        if (rel && state.docCurrent !== rel) {
            state.docCurrent = rel;
            state.docTab = 'preview';
            state.docEditing = null;
        }
        setPage(title, `${files.length} ${plural(files.length, 'документ', 'документа', 'документов')}`, [
            action('Проверить', 'secondary', () => routeHash('#/checks'), 'checks')
        ]);
        const inner = h('div', { class: 'view-inner' });
        if (state.mode === 'file') {
            inner.append(banner('Открыт один файл реестра. Документы каталога недоступны.', 'warning'));
        }
        const listPanel = h('section', { class: 'panel list-panel' });
        listPanel.append(
            h(
                'div',
                { class: 'panel-body tight' },
                h(
                    'div',
                    { class: 'search-box' },
                    icon('search'),
                    h('input', {
                        class: 'input',
                        type: 'search',
                        placeholder: 'Поиск документа',
                        value: state.docSearch,
                        oninput: (event) => {
                            const value = event.target.value;
                            state.docSearch = value;
                            renderDocs(kind, state.route.param, title);
                            const input = document.querySelector('.docs-layout .search-box input');
                            if (input) {
                                input.focus();
                                input.setSelectionRange(value.length, value.length);
                            }
                        }
                    })
                )
            )
        );
        const rows = h('div', { class: 'list-rows' });
        for (const file of all) {
            const active = file.rel === rel;
            rows.append(
                h(
                    'button',
                    {
                        class: `list-row${active ? ' active' : ''}`,
                        type: 'button',
                        onclick: () => routeHash(`${kind === 'playbook' ? '#/playbooks' : kind === 'template' ? '#/templates' : '#/instructions'}/${encodeURIComponent(file.rel)}`)
                    },
                    h(
                        'div',
                        { class: 'list-row-main' },
                        h('div', { class: 'list-row-title' }, h('span', { class: 'truncate' }, file.title || file.rel)),
                        h('div', { class: 'list-row-meta' }, file.rel)
                    )
                )
            );
        }
        if (all.length === 0) rows.append(h('div', { class: 'panel-body muted' }, 'Документов нет.'));
        listPanel.append(rows);
        const viewer = h('section', { class: 'panel doc-viewer' });
        if (!rel) {
            viewer.append(viewEmpty('Выберите документ', 'Слева появится список файлов каталога.'));
        } else {
            const file = files.find((item) => item.rel === rel);
            const text = state.files[rel];
            if (text === undefined) {
                viewer.append(h('div', { class: 'panel-body muted' }, 'Чтение документа…'));
                readDoc(rel);
            } else {
                viewer.append(docHeader(file, rel));
                if (state.docEditing && state.docEditing.rel === rel) viewer.append(docEditor(rel));
                else viewer.append(docContent(rel, text, file));
            }
        }
        inner.append(h('div', { class: 'docs-layout' }, listPanel, viewer));
        clear($('view')).append(inner);
    }

    async function readDoc(rel) {
        if (!state.adapter || !state.root) return;
        const result = await state.adapter.readCatalogFile(state.root, rel);
        if (result && result.ok) {
            state.files[rel] = result.text;
            state.hashes[rel] = result.hash;
            state.mods[rel] = result.modified || 0;
            renderRoute();
        } else {
            showToast((result && result.message) || 'Не удалось прочитать документ');
        }
    }

    function docHeader(file, rel) {
        const editable = rel !== 'README.md';
        const tabs = h(
            'div',
            { class: 'tabs', role: 'tablist' },
            h(
                'button',
                {
                    type: 'button',
                    role: 'tab',
                    'aria-selected': state.docTab === 'preview' ? 'true' : 'false',
                    onclick: () => {
                        state.docTab = 'preview';
                        state.docEditing = null;
                        renderRoute();
                    }
                },
                'Просмотр'
            ),
            h(
                'button',
                {
                    type: 'button',
                    role: 'tab',
                    'aria-selected': state.docTab === 'source' ? 'true' : 'false',
                    onclick: () => {
                        state.docTab = 'source';
                        state.docEditing = null;
                        renderRoute();
                    }
                },
                'Исходник'
            )
        );
        return h(
            'header',
            { class: 'doc-head' },
            h('div', null, h('h2', null, (file && file.title) || rel), h('div', { class: 'doc-path' }, rel)),
            h(
                'div',
                { class: 'row' },
                tabs,
                editable && !state.docEditing
                    ? h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => startDocEdit(rel) }, icon('template'), h('span', null, 'Редактировать'))
                    : null
            )
        );
    }

    function docContent(rel, text, file) {
        if (state.docTab === 'source') {
            return h('div', { class: 'doc-body' }, h('pre', { class: 'md-code' }, h('code', null, text)));
        }
        const body = h('div', { class: 'doc-body' });
        body.append(h('div', { class: 'markdown', innerHTML: Render.renderMarkdown(text) }));
        return body;
    }

    function startDocEdit(rel) {
        state.docEditing = { rel, text: state.files[rel] || '' };
        renderRoute();
    }

    function docEditor(rel) {
        const textarea = h('textarea', {
            class: 'textarea textarea-code',
            spellcheck: 'false',
            value: state.docEditing.text,
            oninput: (event) => {
                state.docEditing.text = event.target.value;
            }
        });
        return h(
            'div',
            null,
            h('div', { class: 'edit-area' }, textarea),
            h(
                'div',
                { class: 'edit-actions' },
                h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => { state.docEditing = null; renderRoute(); } }, 'Отмена'),
                h('button', { class: 'btn btn-primary', type: 'button', onclick: () => saveDocEditor(rel) }, icon('save'), h('span', null, 'Сохранить'))
            )
        );
    }

    async function saveDocEditor(rel) {
        if (!state.docEditing) return;
        const text = state.docEditing.text;
        await persistDoc(rel, text, {
            onSuccess: () => {
                state.docEditing = null;
                state.docTab = 'preview';
            }
        });
    }

    /* ---------- проверки ---------- */

    function renderChecks() {
        const summary = state.checks.summary;
        setPage('Проверки', `${summary.errors} ошибок · ${summary.warnings} предупреждений`, [
            action('Перепроверить', 'secondary', () => { state.checks = Checks.runChecks({ files: state.files, scripts: (state.scan && state.scan.scripts) || [] }); updateShell(); renderRoute(); }, 'refresh')
        ]);
        const inner = h('div', { class: 'view-inner' });
        if (!state.root && state.mode !== 'file') {
            inner.append(viewEmpty('Каталог не открыт', 'Проверки работают по открытому каталогу.'));
            clear($('view')).append(inner);
            return;
        }
        const filters = [
            ['all', 'Все', state.checks.issues.length],
            ['error', 'Ошибки', summary.errors],
            ['warning', 'Предупреждения', summary.warnings],
            ['info', 'Подсказки', summary.infos]
        ];
        const filterRow = h('div', { class: 'check-summary' });
        for (const [key, label, count] of filters) {
            filterRow.append(
                h(
                    'button',
                    {
                        class: 'chip chip-button',
                        type: 'button',
                        'aria-pressed': state.checkFilter === key ? 'true' : 'false',
                        onclick: () => {
                            state.checkFilter = key;
                            renderRoute();
                        }
                    },
                    `${label} · ${count}`
                )
            );
        }
        inner.append(filterRow);
        const issues = state.checks.issues.filter((issue) => state.checkFilter === 'all' || issue.severity === state.checkFilter);
        if (issues.length === 0) {
            inner.append(viewEmpty('Проверки чистые', 'Ошибок и предупреждений по текущим правилам нет.'));
            clear($('view')).append(inner);
            return;
        }
        const grouped = new Map();
        for (const issue of issues) {
            if (!grouped.has(issue.file)) grouped.set(issue.file, []);
            grouped.get(issue.file).push(issue);
        }
        for (const [file, fileIssues] of grouped) {
            const panel = h('section', { class: 'panel check-group' });
            panel.append(h('div', { class: 'check-file' }, icon('template'), h('span', { class: 'mono' }, file), h('span', { class: 'badge' }, `${fileIssues.length}`)));
            const rows = h('div');
            for (const issue of fileIssues) {
                const row = h(
                    'div',
                    { class: `check-row ${issue.severity}` },
                    icon(severityIcon(issue.severity)),
                    h(
                        'div',
                        { class: 'check-copy' },
                        h('strong', null, issue.message),
                        h('small', null, `${severityLabel(issue.severity)}${issue.target && issue.target.name ? ` · ${issue.target.name}` : ''}`)
                    ),
                    h('span', { class: 'check-line' }, issue.line ? `строка ${issue.line}` : '')
                );
                row.addEventListener('click', () => openIssue(issue));
                row.style.cursor = 'pointer';
                rows.append(row);
            }
            panel.append(rows);
            inner.append(panel);
        }
        clear($('view')).append(inner);
    }

    /* ---------- история ---------- */

    function renderHistory() {
        setPage('История', state.mode === 'native' ? 'Резервные копии файлов каталога' : 'Доступно в настольной версии', [
            action('Обновить', 'secondary', () => { state.history = { loading: false, loaded: false, items: [], error: null }; renderRoute(); }, 'refresh')
        ]);
        const inner = h('div', { class: 'view-inner' });
        if (state.mode !== 'native') {
            inner.append(viewEmpty('Резервные копии недоступны', 'В браузере и режиме одного файла история не ведётся. Настольная версия хранит до пяти копий каждого файла.'));
            clear($('view')).append(inner);
            return;
        }
        if (!state.history.loaded && !state.history.loading) {
            state.history.loading = true;
            inner.append(h('div', { class: 'panel panel-body muted' }, 'Собираю историю…'));
            clear($('view')).append(inner);
            loadHistory();
            return;
        }
        if (state.history.loading) {
            inner.append(h('div', { class: 'panel panel-body muted' }, 'Собираю историю…'));
            clear($('view')).append(inner);
            return;
        }
        if (state.history.error) {
            inner.append(banner(state.history.error, 'error'));
            clear($('view')).append(inner);
            return;
        }
        if (state.history.items.length === 0) {
            inner.append(viewEmpty('Копий пока нет', 'Первое сохранение из приложения создаст резервную копию.'));
            clear($('view')).append(inner);
            return;
        }
        const grouped = new Map();
        for (const item of state.history.items) {
            if (!grouped.has(item.rel)) grouped.set(item.rel, []);
            grouped.get(item.rel).push(item);
        }
        for (const [rel, items] of grouped) {
            const panel = h('section', { class: 'panel history-group' });
            panel.append(h('div', { class: 'panel-head' }, h('h2', null, rel), h('span', { class: 'badge' }, `${items.length}`)));
            const rows = h('div');
            for (const item of items) {
                const row = h(
                    'button',
                    { class: 'history-row', type: 'button', onclick: () => showBackup(rel, item) },
                    h('span', { class: 'history-time' }, formatDate(item.modified)),
                    h('span', { class: 'truncate', style: 'flex:1' }, item.name),
                    h('span', { class: 'history-size' }, formatBytes(item.bytes))
                );
                rows.append(row);
            }
            panel.append(rows);
            inner.append(panel);
        }
        clear($('view')).append(inner);
    }

    async function loadHistory() {
        if (state.mode !== 'native' || !state.adapter) return;
        state.history.loading = true;
        const rels = [INVENTORY_REL, 'RULES.md', 'AGENTS.md', ...((state.scan && state.scan.files) || []).filter((file) => file.kind === 'playbook' || file.kind === 'template').map((file) => file.rel)];
        const items = [];
        let error = null;
        for (const rel of rels) {
            const result = await state.adapter.listCatalogBackups(state.root, rel);
            if (result && result.ok) {
                for (const backup of result.backups || []) items.push(Object.assign({ rel }, backup));
            } else if (result && result.message) {
                error = result.message;
            }
        }
        items.sort((a, b) => (b.modified || 0) - (a.modified || 0));
        state.history = { loading: false, loaded: true, items, error };
        renderRoute();
    }

    async function showBackup(rel, backup) {
        const result = await state.adapter.readCatalogBackup(state.root, rel, backup.name);
        if (!result || !result.ok) {
            showToast((result && result.message) || 'Не удалось прочитать резервную копию');
            return;
        }
        const current = state.files[rel] || '';
        const rows = Diff.diffLines(result.text, current).slice(0, 600);
        const diff = h('div', { class: 'diff' });
        for (const row of rows) {
            diff.append(
                h(
                    'div',
                    { class: `diff-row ${row.type}` },
                    h('span', { class: 'ln' }, row.oldLine == null ? '' : row.oldLine),
                    h('span', { class: 'ln' }, row.newLine == null ? '' : row.newLine),
                    h('span', null, `${row.type === 'add' ? '+' : row.type === 'remove' ? '−' : ' '} ${row.text}`)
                )
            );
        }
        const summary = Diff.summary(Diff.diffLines(result.text, current));
        showModal({
            title: `Резервная копия ${backup.name}`,
            body: h(
                'div',
                { class: 'stack' },
                h('p', null, `${formatDate(backup.modified)} · добавлено ${summary.added}, удалено ${summary.removed}`),
                diff
            ),
            actions: [
                { label: 'Закрыть' },
                {
                    label: 'Восстановить',
                    kind: 'primary',
                    onClick: () => confirmRestore(rel, backup, result.text)
                }
            ]
        });
    }

    function confirmRestore(rel, backup, text) {
        showModal({
            title: 'Восстановить версию?',
            body: `Текущее содержимое ${rel} сначала уйдёт в новую резервную копию, затем будет записана выбранная версия.`,
            actions: [
                { label: 'Отмена' },
                {
                    label: 'Восстановить',
                    kind: 'primary',
                    onClick: async () => {
                        if (rel === INVENTORY_REL) {
                            const doc = Yaml.parse(text);
                            if (doc.issues.length) {
                                showToast('Копия реестра не разбирается');
                                return;
                            }
                            await persistInventory(text, { onSuccess: () => routeHash('#/history') });
                        } else {
                            await persistDoc(rel, text, { onSuccess: () => routeHash('#/history') });
                        }
                    }
                }
            ]
        });
    }

    /* ---------- настройки ---------- */

    async function renderSettings() {
        setPage('Настройки', 'Пути и диагностика приложения', [
            action('Сменить каталог', 'primary', openCatalog, 'folder')
        ]);
        const inner = h('div', { class: 'view-inner' });
        const diagnostics = state.diagnostics || {};
        const modeLabel = state.mode === 'native' ? 'Настольное приложение' : state.mode === 'browser' ? 'Браузер, каталог' : state.mode === 'file' ? 'Браузер, один файл' : 'Не выбран';
        const kv = h(
            'dl',
            { class: 'kv' },
            h('dt', null, 'Режим'),
            h('dd', null, modeLabel),
            h('dt', null, 'Каталог'),
            h('dd', null, state.rootLabel || '—'),
            h('dt', null, 'Реестр'),
            h('dd', null, state.root || state.fileName || '—'),
            h('dt', null, 'Файл'),
            h('dd', null, state.mode === 'file' ? state.fileName : INVENTORY_REL),
            h('dt', null, 'Версия'),
            h('dd', null, diagnostics.version || '—'),
            h('dt', null, 'Каталог данных'),
            h('dd', null, diagnostics.dataDir || '—'),
            h('dt', null, 'Журнал запуска'),
            h('dd', null, diagnostics.logPath || '—')
        );
        inner.append(
            h(
                'div',
                { class: 'settings-grid' },
                h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', null, 'Приложение')), h('div', { class: 'panel-body' }, kv)),
                h(
                    'section',
                    { class: 'panel' },
                    h('div', { class: 'panel-head' }, h('h2', null, 'Каталог')),
                    h(
                        'div',
                        { class: 'panel-body stack' },
                        h('p', { class: 'muted small' }, 'Приложение читает servers/inventory.yaml, playbooks, templates, RULES.md и AGENTS.md. Сеть не используется.'),
                        h(
                            'div',
                            { class: 'row' },
                            action('Открыть инструкции', 'secondary', () => routeHash('#/instructions'), 'instructions'),
                            action('Проверить каталог', 'secondary', () => routeHash('#/checks'), 'checks')
                        ),
                        state.scan && state.scan.legacy_inventory
                            ? h('div', { class: 'banner' }, icon('warning'), h('div', null, 'Найден старый servers/inventory.md. Его можно перенести в YAML; исходный файл останется на месте.'))
                            : null,
                        state.scan && state.scan.legacy_inventory
                            ? action('Перенести из inventory.md', 'secondary', importLegacy, 'refresh')
                            : null,
                        state.mode === 'browser' ? action('Открыть inventory.yaml', 'secondary', pickSingleFile, 'template') : null
                    )
                )
            )
        );
        inner.append(
            h(
                'div',
                { class: 'panel panel-body stack' },
                h('h2', null, 'Чего приложение не делает'),
                h('p', { class: 'muted small' }, 'Не подключается к серверам, не запускает плейбуки и не отправляет файлы в сеть. Секреты в реестр не записываются.')
            )
        );
        clear($('view')).append(inner);
        if (state.mode === 'native' && state.adapter && !state.diagnostics) {
            try {
                state.diagnostics = await state.adapter.getDiagnostics();
                if (state.route.name === 'settings') renderSettings();
            } catch {
                state.diagnostics = {};
            }
        }
    }

    async function importLegacy() {
        if (!state.adapter || !state.root) {
            showToast('Сначала откройте каталог');
            return;
        }
        const legacy = await state.adapter.readLegacyInventory(state.root);
        if (!legacy || !legacy.ok) {
            showToast((legacy && legacy.message) || 'Не удалось прочитать inventory.md');
            return;
        }
        const converted = Legacy.convert(legacy.text);
        if (converted.missingSection || converted.issues.length) {
            showToast(`Не удалось разобрать старый реестр: ${converted.issues[0] ? converted.issues[0].message : 'нет секции ## Серверы'}`);
            return;
        }
        const hasYaml = Boolean(state.scan && state.scan.has_inventory);
        showModal({
            title: 'Перенести inventory.md в YAML?',
            body: hasYaml
                ? 'inventory.yaml уже существует и будет заменён. Старый Markdown останется на месте, текущий YAML уйдёт в резервную копию.'
                : 'Будет создан inventory.yaml. Старый Markdown останется на месте, его можно удалить вручную.',
            actions: [
                { label: 'Отмена' },
                {
                    label: 'Перенести',
                    kind: 'primary',
                    onClick: async () => {
                        const ok = await persistInventory(converted.text, {
                            create: !hasYaml,
                            onSuccess: async () => {
                                if (state.mode === 'native') await loadNative(state.root);
                                else if (state.mode === 'browser') await loadBrowser(state.root);
                                showToast('Реестр перенесён в YAML');
                            }
                        });
                        if (ok) routeHash('#/servers');
                    }
                }
            ]
        });
    }

    /* ---------- палитра ---------- */

    function buildPalette() {
        const items = [
            { label: 'Обзор', sub: 'Раздел', icon: 'overview', hash: '#/overview' },
            { label: 'Серверы', sub: 'Раздел', icon: 'server', hash: '#/servers' },
            { label: 'Плейбуки', sub: 'Раздел', icon: 'playbook', hash: '#/playbooks' },
            { label: 'Шаблоны', sub: 'Раздел', icon: 'template', hash: '#/templates' },
            { label: 'Инструкции', sub: 'Раздел', icon: 'instructions', hash: '#/instructions' },
            { label: 'Проверки', sub: 'Раздел', icon: 'checks', hash: '#/checks' },
            { label: 'История', sub: 'Раздел', icon: 'history', hash: '#/history' },
            { label: 'Настройки', sub: 'Раздел', icon: 'settings', hash: '#/settings' }
        ];
        for (const server of (state.inventory && state.inventory.servers) || []) {
            items.push({ label: server.name, sub: 'Сервер', icon: 'server', hash: `#/servers/${encodeURIComponent(server.name)}` });
        }
        for (const file of (state.scan && state.scan.files) || []) {
            if (!['playbook', 'template', 'instructions'].includes(file.kind)) continue;
            const hash =
                file.kind === 'playbook'
                    ? `#/playbooks/${encodeURIComponent(file.rel)}`
                    : file.kind === 'template'
                      ? `#/templates/${encodeURIComponent(file.rel)}`
                      : `#/instructions/${encodeURIComponent(file.rel)}`;
            items.push({ label: file.title || file.rel, sub: kindLabel(file.kind), icon: file.kind === 'playbook' ? 'playbook' : file.kind === 'template' ? 'template' : 'instructions', hash });
        }
        state.palette.items = items;
    }

    function openPalette() {
        buildPalette();
        state.palette.lastFocus = document.activeElement;
        state.palette.open = true;
        state.palette.index = 0;
        $('palette').classList.remove('hidden');
        $('palette-input').value = '';
        renderPalette();
        setTimeout(() => $('palette-input').focus(), 0);
    }

    function closePalette() {
        state.palette.open = false;
        $('palette').classList.add('hidden');
        $('palette-input').value = '';
        if (state.palette.lastFocus && typeof state.palette.lastFocus.focus === 'function') state.palette.lastFocus.focus();
    }

    function renderPalette() {
        const query = $('palette-input').value.trim().toLowerCase();
        const items = state.palette.items.filter((item) => !query || `${item.label} ${item.sub}`.toLowerCase().includes(query));
        state.palette.filtered = items;
        if (state.palette.index >= items.length) state.palette.index = Math.max(0, items.length - 1);
        const list = clear($('palette-list'));
        if (items.length === 0) {
            list.append(h('div', { class: 'palette-empty' }, 'Ничего не найдено'));
            return;
        }
        items.forEach((item, index) => {
            const row = h(
                'button',
                {
                    class: 'palette-item',
                    type: 'button',
                    role: 'option',
                    'aria-selected': index === state.palette.index ? 'true' : 'false',
                    onclick: () => selectPalette(index)
                },
                icon(item.icon),
                h('span', { class: 'palette-item-main' }, h('strong', null, item.label), h('small', null, item.sub)),
                h('span', { class: 'chip' }, item.hash.replace('#/', ''))
            );
            list.append(row);
        });
        const active = list.children[state.palette.index];
        if (active) active.scrollIntoView({ block: 'nearest' });
    }

    function selectPalette(index) {
        const item = state.palette.filtered[index];
        if (!item) return;
        closePalette();
        routeHash(item.hash);
    }

    /* ---------- события ---------- */

    function bindEvents() {
        window.addEventListener('hashchange', () => {
            state.route = parseHash();
            if (state.route.name !== 'servers') state.editing = null;
            state.docSearch = state.route.name === 'playbooks' || state.route.name === 'templates' || state.route.name === 'instructions' ? state.docSearch : '';
            renderRoute();
        });
        $('catalog-card').addEventListener('click', openCatalog);
        $('rail-settings').addEventListener('click', () => routeHash('#/settings'));
        $('palette-open').addEventListener('click', openPalette);
        for (const button of document.querySelectorAll('.theme-btn')) {
            button.addEventListener('click', () => applyTheme(button.dataset.themeValue));
        }
        $('modal-close').addEventListener('click', closeModal);
        $('modal').addEventListener('click', (event) => {
            if (event.target === $('modal')) closeModal();
        });
        $('modal').addEventListener('keydown', trapFocus);
        $('palette').addEventListener('click', (event) => {
            if (event.target === $('palette')) closePalette();
        });
        $('palette-input').addEventListener('input', () => {
            state.palette.index = 0;
            renderPalette();
        });
        $('palette-input').addEventListener('keydown', (event) => {
            if (event.key === 'ArrowDown') {
                event.preventDefault();
                state.palette.index = Math.min(state.palette.filtered.length - 1, state.palette.index + 1);
                renderPalette();
            } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                state.palette.index = Math.max(0, state.palette.index - 1);
                renderPalette();
            } else if (event.key === 'Enter') {
                event.preventDefault();
                selectPalette(state.palette.index);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                closePalette();
            }
        });
        $('file-input').addEventListener('change', handleFileInput);
        const drawer = $('server-drawer');
        if (drawer) {
            drawer.addEventListener('click', (event) => {
                if (event.target === drawer) closeServerDrawer();
            });
            drawer.addEventListener('keydown', (event) => trapFocusIn(drawer, event));
        }
        document.addEventListener('keydown', (event) => {
            const mod = event.ctrlKey || event.metaKey;
            if (mod && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                if (state.palette.open) closePalette();
                else openPalette();
                return;
            }
            if (event.key === 'Escape') {
                if (state.palette.open) {
                    closePalette();
                    return;
                }
                if (state.modalOpen) {
                    closeModal();
                    return;
                }
                if (drawerIsOpen()) {
                    closeServerDrawer();
                    return;
                }
                if (state.editing) {
                    state.editing = null;
                    syncServerDrawer();
                }
                return;
            }
            if (mod && event.key.toLowerCase() === 's') {
                if (state.editing) {
                    event.preventDefault();
                    saveServerForm();
                } else if (state.docEditing) {
                    event.preventDefault();
                    saveDocEditor(state.docEditing.rel);
                }
                return;
            }
            if (mod && event.key.toLowerCase() === 'n') {
                event.preventDefault();
                routeHash('#/servers/new');
            }
        });
    }

    boot().catch((error) => {
        showToast(`Ошибка запуска интерфейса: ${error && error.message ? error.message : error}`);
        renderRoute();
    });
})();

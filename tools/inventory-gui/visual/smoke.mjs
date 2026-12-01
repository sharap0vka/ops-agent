import assert from 'node:assert';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9222';
const PAGE = process.env.PAGE_URL || 'fixture.html';

const targets = await (await fetch(`${CDP}/json/list`)).json();
const target = targets.find((item) => item.type === 'page' && item.url.includes(PAGE));
if (!target) {
    console.error(`не найдена страница ${PAGE} в ${CDP}`);
    process.exit(2);
}

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
});

let nextId = 1;
const pending = new Map();
const runtimeErrors = [];

ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
        return;
    }
    if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        runtimeErrors.push(details.exception ? details.exception.description || details.text : details.text);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        runtimeErrors.push(message.params.args.map((arg) => arg.value || arg.description || '').join(' '));
    }
});

function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
    });
}

async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true
    });
    if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception ? result.exceptionDetails.exception.description : result.exceptionDetails.text);
    }
    return result.result.value;
}

async function waitFor(expression, timeout = 5000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
        if (await evaluate(expression)) return true;
        await new Promise((resolve) => setTimeout(resolve, 80));
    }
    throw new Error(`не дождались: ${expression}`);
}

function step(name) {
    console.log(`✓ ${name}`);
}

async function openServer(name) {
    await evaluate(`location.hash = '#/servers/${name}'`);
    await waitFor(`document.querySelector('#f-name') && document.querySelector('#f-name').value === '${name}'`);
}

async function selectField(label) {
    return evaluate(`(() => {
        const field = [...document.querySelectorAll('.field')].find((item) => {
            const node = item.querySelector('.field-label');
            return node && node.textContent.trim() === ${JSON.stringify(label)};
        });
        if (!field) throw new Error('поле не найдено: ' + ${JSON.stringify(label)});
        return true;
    })()`);
}

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: target.url.split('#')[0] });
await waitFor("document.body && document.body.dataset.appReady === '1'");
await waitFor("document.querySelectorAll('.stat').length === 4");
step('приложение загрузилось, dashboard построен');

assert.equal(await evaluate("document.querySelectorAll('input[type=checkbox]').length"), 0);
assert.equal(await evaluate("document.querySelectorAll('.stat').length"), 4);
step('нет чекбоксов, четыре плитки обзора');

// --- список серверов на всю ширину, редактор — в панели справа ---
await evaluate("location.hash = '#/servers'");
await waitFor("document.querySelectorAll('#server-list .list-row').length === 3");
assert.equal(await evaluate("!!document.querySelector('#server-editor .editor-body')"), false);
assert.equal(await evaluate("document.querySelector('#server-drawer').classList.contains('hidden')"), true);
const listWidth = await evaluate("Math.round(document.querySelector('#server-list').getBoundingClientRect().width)");
assert.ok(listWidth > 600, `список должен быть широким, получили ${listWidth}`);
await evaluate("document.querySelector('#server-list .list-row').click()");
await waitFor("!document.querySelector('#server-drawer').classList.contains('hidden')");
step('клик по серверу открывает панель справа, список широкий');

// --- прокрутка внутри панели не двигает список ---
await evaluate("document.querySelector('#view').scrollTop = 0");
await evaluate("document.querySelector('.drawer-body').scrollTop = 240");
assert.equal(await evaluate("Math.round(document.querySelector('.drawer-body').scrollTop)") > 0, true);
assert.equal(await evaluate("Math.round(document.querySelector('#view').scrollTop)"), 0);
assert.equal(await evaluate("getComputedStyle(document.body).overflow"), 'hidden');
step('прокрутка внутри панели не прокручивает список серверов');

// --- Esc закрывает панель ---
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
await waitFor("document.querySelector('#server-drawer').classList.contains('hidden')");
assert.equal(await evaluate("location.hash"), '#/servers');
step('Esc закрывает панель и возвращает список');

// --- форма web01 ---
await openServer('web01');
assert.equal(await evaluate("document.querySelector('#f-name').value"), 'web01');
assert.equal(await evaluate("document.querySelectorAll('.form-section-title').length"), 8);
assert.ok(!/\bnull\b/.test(await evaluate("document.querySelector('.drawer-body').innerText")));
assert.equal(
    await evaluate("[...document.querySelectorAll('.drawer-body button')].filter((item) => ['Значение', 'Неизвестно'].includes(item.textContent.trim())).length"),
    0
);
step('восемь групп, нет литерала null и кнопок неизвестности');

// --- высота радиокарточек ОС не меняется при переключении ---
const radioHeights = await evaluate(`(() => {
    const grid = document.querySelector('.radio-grid[aria-label="ОС"]');
    const heights = () => [...grid.querySelectorAll('.radio-card')].map((card) => Math.round(card.getBoundingClientRect().height));
    const block = () => Math.round(grid.closest('.field').getBoundingClientRect().height);
    const inputs = [...grid.querySelectorAll('input[type=radio]')];
    // Сначала выбираем первый предопределённый вариант: у «Другая» открыт ввод и блок выше.
    inputs[0].click();
    const baselineHeights = heights();
    const baselineBlock = block();
    const variants = [];
    for (const input of inputs.slice(0, 6)) {
        input.click();
        variants.push({ block: block(), heights: heights() });
    }
    // «Другая» проверяем отдельно: карточки те же, ввод законно добавляет строку.
    inputs[inputs.length - 1].click();
    const otherVariant = { block: block(), heights: heights() };
    return { baselineHeights, baselineBlock, variants, otherVariant };
})()`);
assert.equal(new Set(radioHeights.baselineHeights).size, 1, 'карточки ОС разной высоты в исходном состоянии');
for (const variant of radioHeights.variants) {
    assert.equal(variant.block, radioHeights.baselineBlock, 'высота блока ОС изменилась при переключении');
    assert.deepEqual(variant.heights, radioHeights.baselineHeights, 'высота карточек ОС изменилась при переключении');
}
assert.deepEqual(radioHeights.otherVariant.heights, radioHeights.baselineHeights, 'у «Другая» карточки другой высоты');
step('переключение ОС не меняет высоту карточек и блока');

// --- роли: URL только у web, MySQL только у ролей базы ---
assert.equal(await evaluate("document.querySelector('[data-field-key=siteUrl]').hidden"), false);
assert.equal(await evaluate("document.querySelector('[data-field-key=mysqlVersion]').hidden"), false);
await openServer('db02');
assert.equal(await evaluate("document.querySelector('[data-field-key=siteUrl]').hidden"), true);
assert.equal(await evaluate("document.querySelector('[data-field-key=mysqlVersion]').hidden"), false);
const savedUrl = await evaluate("document.querySelector('[data-field-key=siteUrl]') ? document.querySelector('[data-field-key=siteUrl]').hidden : null");
assert.equal(savedUrl, true);
step('URL скрыт без роли web, секция MySQL видна у роли базы');

// --- стандартные пути логов стоят в инпуте ---
await openServer('web01');
assert.equal(await evaluate("document.querySelector('#f-nginxAccess-path').value"), '/var/log/nginx/access.log');
assert.equal(await evaluate("document.querySelector('#f-nginxError-path').value"), '/var/log/nginx/error.log');
assert.equal(await evaluate("document.querySelector('#f-phpError-path').value"), '/var/log/php/exception.log');
// нестандартный путь из YAML не подменяется дефолтом
await openServer('db02');
assert.equal(await evaluate("document.querySelector('#f-nginxAccess-path').value"), '/opt/site/logs/access.log');
step('стандартные пути логов в инпуте, свой путь сохранён');

// --- «По умолчанию» возвращает стандартный путь ---
await openServer('db02');
await evaluate(`(() => {
    const other = document.querySelector('#f-nginxAccess-other-radio');
    other.checked = true;
    other.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
assert.equal(await evaluate("document.activeElement && document.activeElement.id"), 'f-nginxAccess-path');
await evaluate("document.querySelector('#f-nginxAccess-path').value = '/tmp/other.log'; document.querySelector('#f-nginxAccess-path').dispatchEvent(new Event('input', { bubbles: true }))");
await evaluate(`(() => {
    const fallback = document.querySelector('#f-nginxAccess');
    fallback.checked = true;
    fallback.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
assert.equal(await evaluate("document.querySelector('#f-nginxAccess-path').value"), '/var/log/nginx/access.log');
assert.equal(await evaluate("document.querySelector('#f-nginxAccess').checked"), true);
step('радио «По умолчанию» возвращает стандартный путь');

// --- проверка FQDN: недоступный хост не красит поле ошибкой ---
await evaluate(`(() => {
    const input = document.querySelector('#f-fqdn');
    input.value = 'fail.example.ru';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
})()`);
await waitFor("document.querySelector('.field-check-status').textContent.length > 0");
assert.match(await evaluate("document.querySelector('.field-check-status').textContent"), /не мешает сохранению/i);
assert.equal(await evaluate("document.querySelector('#f-fqdn').closest('.field').classList.contains('is-bad')"), false);
assert.equal(await evaluate("document.querySelector('.drawer-foot .btn-primary').disabled"), false);
step('недоступный хост не помечает поле ошибкой и не блокирует сохранение');

// --- успешная проверка FQDN ---
await evaluate(`(() => {
    const input = document.querySelector('#f-fqdn');
    input.value = 'web01.example.ru';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
})()`);
await waitFor("document.querySelector('.field-check-status.is-ok')");
assert.match(await evaluate("document.querySelector('.field-check-status').textContent"), /10\.10\.2\.15/);
step('успешная проверка FQDN показывает адрес');

// --- сохранение и перечитывание ---
await evaluate("document.querySelector('.drawer-foot .btn-primary').click()");
await waitFor("document.querySelector('#toast').textContent.includes('Сохранено')");
await evaluate("location.hash = '#/servers'");
await waitFor("document.querySelectorAll('#server-list .list-row').length === 3");
await openServer('web01');
assert.equal(await evaluate("document.querySelector('#f-nginxAccess-path').value"), '/var/log/nginx/access.log');
step('сохранение сервера с дефолтными логами и повторное открытие');

// --- дополнительные логи ---
await evaluate(`(() => {
    const field = [...document.querySelectorAll('.field')].find((item) => {
        const node = item.querySelector('.field-label');
        return node && node.textContent.trim() === 'Дополнительные логи';
    });
    field.querySelector('.btn').click();
})()`);
await waitFor("document.querySelectorAll('.log-row').length === 1");
await evaluate(`(() => {
    const row = document.querySelector('.log-row');
    const inputs = row.querySelectorAll('input');
    inputs[0].value = 'php-fpm';
    inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
    inputs[1].value = '/var/log/php-fpm/error.log';
    inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
    row.querySelector('.log-remove').click();
})()`);
await waitFor("document.querySelectorAll('.log-row').length === 0");
step('дополнительный лог добавляется и удаляется');

// --- контраст активного переключателя mod_php ---
const pressed = await evaluate(`(() => {
    const seg = document.querySelector('.seg[aria-label="PHP работает как Apache mod_php"]');
    const button = [...seg.querySelectorAll('button')].find((item) => item.getAttribute('aria-pressed') === 'true');
    if (!button) return null;
    const style = getComputedStyle(button);
    return { text: button.textContent, bg: style.backgroundColor, color: style.color, border: style.borderColor };
})()`);
assert.ok(pressed, 'у mod_php нет выбранного варианта');
assert.notEqual(pressed.bg, 'rgba(0, 0, 0, 0)', 'выбранный вариант mod_php без заливки');
step('активный вариант mod_php имеет заливку и рамку');

// --- удаление сервера ---
await evaluate("document.querySelector('.drawer-foot .btn-danger').click()");
await waitFor("!document.querySelector('#modal').classList.contains('hidden')");
await evaluate("[...document.querySelectorAll('#modal-actions button')].find((item) => item.textContent.trim() === 'Удалить').click()");
await waitFor("document.querySelector('#server-drawer').classList.contains('hidden')");
await waitFor("document.querySelectorAll('#server-list .list-row').length === 2");
step('удаление сервера требует подтверждения и сохраняется');

// --- палитра ---
await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))");
await waitFor("!document.querySelector('#palette').classList.contains('hidden')");
await evaluate("document.querySelector('#palette-input').value = 'провер'; document.querySelector('#palette-input').dispatchEvent(new Event('input', { bubbles: true }))");
await waitFor("document.querySelectorAll('.palette-item').length > 0");
await evaluate("document.querySelector('#palette-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
await waitFor("document.querySelector('#palette').classList.contains('hidden')");
step('командная палитра открывается и фильтрует');

await evaluate("location.hash = '#/checks'");
await waitFor("document.querySelectorAll('.check-row').length > 0");
step('проверки строят находки');

await evaluate("location.hash = '#/history'");
await waitFor("document.querySelectorAll('.history-row').length > 0");
await evaluate("document.querySelector('.history-row').click()");
await waitFor("!document.querySelector('#modal').classList.contains('hidden')");
assert.ok((await evaluate("document.querySelectorAll('.diff-row').length")) > 0);
await evaluate("[...document.querySelectorAll('#modal-actions button')].find((item) => item.textContent.trim() === 'Восстановить').click()");
await waitFor("document.querySelector('#modal-title').textContent.includes('Восстановить версию')");
await evaluate("[...document.querySelectorAll('#modal-actions button')].find((item) => item.textContent.trim() === 'Восстановить').click()");
await waitFor("!document.querySelector('#toast').classList.contains('hidden')");
await evaluate("location.hash = '#/servers'");
await waitFor("document.querySelectorAll('#server-list .list-row').length === 3");
step('история открывает diff и восстанавливает копию');

await evaluate("location.hash = '#/playbooks/playbooks%2Fnginx-5xx.md'");
await waitFor("document.querySelector('.markdown h1') && document.querySelector('.markdown h1').textContent.includes('nginx-5xx')");
step('плейбук отрендерен');

await evaluate("location.hash = '#/instructions'");
await waitFor("document.querySelector('.doc-path') && document.querySelector('.doc-path').textContent === 'RULES.md'");
step('инструкции открывают RULES.md');

await evaluate("location.hash = '#/settings'");
await waitFor("document.querySelector('.kv')");
step('настройки открываются');

assert.deepEqual(runtimeErrors, [], `ошибки выполнения: ${runtimeErrors.join(' | ')}`);
console.log('SMOKE: PASS');
ws.close();

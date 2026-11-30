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

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: target.url.split('#')[0] });
await waitFor("document.body && document.body.dataset.appReady === '1'");
await waitFor("document.querySelectorAll('.stat').length === 4");
step('приложение загрузилось, dashboard построен');

assert.equal(await evaluate("document.querySelectorAll('input[type=checkbox]').length"), 0);
assert.equal(await evaluate("document.querySelectorAll('.stat').length"), 4);
step('нет чекбоксов, четыре плитки обзора');

await evaluate("location.hash = '#/servers/web01'");
await waitFor("document.querySelector('#f-name') && document.querySelector('#f-name').value === 'web01'");
step('редактор сервера открыт');

const before = await evaluate("document.querySelector('#f-fqdn').value");
assert.equal(before, 'web01.example.ru');
assert.equal(
    await evaluate("[...document.querySelectorAll('.editor button')].filter((item) => ['Значение', 'Неизвестно'].includes(item.textContent.trim())).length"),
    0
);
step('у полей нет кнопок «Значение» и «Неизвестно»');

await evaluate("location.hash = '#/servers/db02'");
await waitFor("document.querySelector('#f-nginxAccess')");
assert.equal(await evaluate("document.querySelector('#f-nginxAccess').disabled"), false);
assert.equal(await evaluate("document.querySelector('#f-nginxAccess').value"), '');
assert.equal(await evaluate("document.querySelector('#f-nginxAccess').placeholder"), 'TODO(user): nginx access log');
await evaluate(`(() => {
    const input = document.querySelector('#f-nginxAccess');
    input.value = '/var/log/nginx/access.log';
    input.dispatchEvent(new Event('input', { bubbles: true }));
})()`);
await evaluate("document.querySelector('.editor-foot .btn-primary').click()");
await waitFor("document.querySelector('#toast').textContent.includes('Сохранено')");
await waitFor("document.querySelector('#f-nginxAccess') && document.querySelector('#f-nginxAccess').value === '/var/log/nginx/access.log'");
step('неизвестное поле редактируемо, показывает TODO-плейсхолдер и сохраняет ввод');

await evaluate("location.hash = '#/servers/tools01'");
await waitFor("document.querySelector('#f-name') && document.querySelector('#f-name').value === 'tools01'");
await evaluate(`(() => {
    const field = [...document.querySelectorAll('.field')].find((item) => item.querySelector('.field-label') && item.querySelector('.field-label').textContent.trim() === 'PHP работает как Apache mod_php');
    const yes = [...field.querySelectorAll('button[data-value]')].find((item) => item.textContent.trim() === 'да');
    yes.click();
    yes.click();
})()`);
assert.equal(
    await evaluate(`(() => {
        const field = [...document.querySelectorAll('.field')].find((item) => item.querySelector('.field-label') && item.querySelector('.field-label').textContent.trim() === 'PHP работает как Apache mod_php');
        return [...field.querySelectorAll('button[data-value]')].filter((item) => item.getAttribute('aria-pressed') === 'true').length;
    })()`),
    0
);
await evaluate(`(() => {
    const field = [...document.querySelectorAll('.field')].find((item) => item.querySelector('.field-label') && item.querySelector('.field-label').textContent.trim() === 'Роли');
    [...field.querySelectorAll('button')].find((item) => item.textContent.trim() === 'tools').click();
})()`);
await evaluate("document.querySelector('.editor-foot .btn-primary').click()");
await waitFor("document.querySelector('#toast').textContent.includes('Сохранено')");
await waitFor("document.querySelector('#f-name') && document.querySelector('#f-name').value === 'tools01'");
assert.equal(
    await evaluate(`(() => {
        const fields = [...document.querySelectorAll('.field')];
        const roles = fields.find((item) => item.querySelector('.field-label') && item.querySelector('.field-label').textContent.trim() === 'Роли');
        const php = fields.find((item) => item.querySelector('.field-label') && item.querySelector('.field-label').textContent.trim() === 'PHP работает как Apache mod_php');
        return [...roles.querySelectorAll('button')].concat([...php.querySelectorAll('button')]).filter((item) => item.getAttribute('aria-pressed') === 'true').length;
    })()`),
    0
);
step('снятие ролей и повторный клик по «да» сохраняются как неизвестное значение');

await evaluate("location.hash = '#/servers/web01'");
await waitFor("document.querySelector('#f-name') && document.querySelector('#f-name').value === 'web01'");
await evaluate("document.querySelector('.editor-foot .btn-primary').click()");
await waitFor("!document.querySelector('#toast').classList.contains('hidden')");
assert.match(await evaluate("document.querySelector('#toast').textContent"), /Сохранено/);
step('сохранение сервера показало тост');

await evaluate("document.querySelector('.editor-foot .btn-danger').click()");
await waitFor("!document.querySelector('#modal').classList.contains('hidden')");
await evaluate("[...document.querySelectorAll('#modal-actions button')].find((item) => item.textContent.trim() === 'Удалить').click()");
await waitFor("document.querySelectorAll('.list-row').length === 2");
step('удаление сервера требует подтверждения и сохраняется');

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
await waitFor("document.querySelectorAll('.list-row').length === 3");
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

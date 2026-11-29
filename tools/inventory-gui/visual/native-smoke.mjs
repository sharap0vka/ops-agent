import assert from 'node:assert';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9223';
const targets = await (await fetch(`${CDP}/json/list`)).json();
const target = targets.find((item) => item.type === 'page');
if (!target) {
    console.error('страница WebView2 не найдена');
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
        const item = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) item.reject(new Error(message.error.message));
        else item.resolve(message.result);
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
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
}
async function waitFor(expression, timeout = 5000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
        if (await evaluate(expression)) return;
        await new Promise((resolve) => setTimeout(resolve, 80));
    }
    throw new Error(`не дождались: ${expression}`);
}
await send('Runtime.enable');
await waitFor("document.body && document.body.dataset.appReady === '1'");
assert.equal(await evaluate('Boolean(window.OpsNative)'), true, 'должен быть нативный адаптер');
assert.equal(await evaluate("document.querySelectorAll('input[type=checkbox]').length"), 0);
assert.equal(await evaluate("document.querySelectorAll('.stat').length"), 4);
assert.match(await evaluate("document.querySelector('#catalog-name').textContent"), /ops-agent/);
console.log('✓ нативное приложение загрузило каталог ops-agent');

await evaluate("location.hash = '#/servers/example-web01'");
await waitFor("document.querySelector('#f-name') && document.querySelector('#f-name').value === 'example-web01'");
assert.equal(await evaluate("document.querySelectorAll('input[type=checkbox]').length"), 0);
console.log('✓ редактор сервера открыт, чекбоксов нет');

await evaluate("location.hash = '#/playbooks/playbooks%2Fmysql-health.md'");
await waitFor("document.querySelector('.markdown h1') && document.querySelector('.markdown h1').textContent.includes('mysql-health')");
console.log('✓ плейбук открыт');

await evaluate("location.hash = '#/templates/templates%2Freport.md'");
await waitFor("document.querySelector('.doc-path') && document.querySelector('.doc-path').textContent.includes('templates/report.md')");
console.log('✓ шаблон отчёта открыт');

await evaluate("location.hash = '#/instructions'");
await waitFor("document.querySelector('.doc-path') && document.querySelector('.doc-path').textContent === 'RULES.md'");
console.log('✓ инструкции открыты');

await evaluate("location.hash = '#/checks'");
await waitFor("document.querySelector('.check-summary')");
console.log('✓ проверки построены');

await evaluate("location.hash = '#/history'");
await waitFor("document.querySelector('.view-inner')");
console.log('✓ история открыта');

await evaluate("location.hash = '#/settings'");
await waitFor("document.querySelector('.kv')");
assert.match(await evaluate("document.querySelector('.kv').textContent"), /Настольное приложение/);
console.log('✓ настройки и диагностика');

assert.deepEqual(runtimeErrors, [], `ошибки выполнения: ${runtimeErrors.join(' | ')}`);
console.log('NATIVE SMOKE: PASS');
ws.close();

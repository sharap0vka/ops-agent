import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9223';
const target = (await (await fetch(`${CDP}/json/list`)).json()).find((item) => item.type === 'page');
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
    if (message.method === 'Runtime.exceptionThrown') runtimeErrors.push(message.params.exceptionDetails.text);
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
async function waitFor(expression, timeout = 6000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
        if (await evaluate(expression)) return;
        await new Promise((resolve) => setTimeout(resolve, 80));
    }
    throw new Error(`не дождались: ${expression}`);
}

const catalog = process.env.CATALOG;
if (!catalog) {
    console.error('нужен CATALOG');
    process.exit(2);
}

await send('Runtime.enable');
await waitFor("document.body && document.body.dataset.appReady === '1'");
await evaluate("location.hash = '#/servers/example-web01'");
await waitFor("document.querySelector('#f-os')");

if (await evaluate("document.querySelector('#f-os').disabled")) {
    await evaluate(`(() => {
        const field = document.querySelector('#f-os').closest('.field');
        const button = [...field.querySelectorAll('button')].find((item) => item.textContent.trim() === 'Значение');
        button.click();
    })()`);
    await waitFor("document.querySelector('#f-os').disabled === false");
}

await evaluate(`(() => {
    const input = document.querySelector('#f-os');
    input.value = 'CentOS 9 / native smoke';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.editor-foot .btn-primary').click();
})()`);
await waitFor("!document.querySelector('#toast').classList.contains('hidden')");
await waitFor("document.querySelector('#toast').textContent.includes('Сохранено')");

const yamlPath = path.join(catalog, 'servers', 'inventory.yaml');
const text = fs.readFileSync(yamlPath, 'utf8');
assert.match(text, /^ {4}os: CentOS 9 \/ native smoke$/m);
const backups = fs.readdirSync(path.join(catalog, 'servers')).filter((name) => name.startsWith('inventory.yaml.bak-'));
assert.ok(backups.length >= 1, 'должна появиться резервная копия');
console.log('✓ нативное сохранение записало inventory.yaml');
console.log(`✓ резервных копий: ${backups.length}`);
assert.deepEqual(runtimeErrors, [], `ошибки выполнения: ${runtimeErrors.join(' | ')}`);
console.log('NATIVE WRITE SMOKE: PASS');
ws.close();

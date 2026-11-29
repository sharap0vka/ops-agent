'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const POJSON_PATH = path.join(__dirname, '..', 'package.json');

test('package.json читается Electron: без BOM и валидный JSON', () => {
    const bytes = fs.readFileSync(POJSON_PATH);
    assert.notDeepEqual(
        Array.from(bytes.slice(0, 3)),
        [0xef, 0xbb, 0xbf],
        'в package.json попал BOM: Electron не сможет его разобрать'
    );
    const parsed = JSON.parse(bytes.toString('utf8'));
    assert.equal(parsed.name, 'ops-agent-inventory-gui');
    assert.ok(parsed.scripts['build:web'], 'должен быть скрипт build:web');
    assert.ok(parsed.devDependencies.electron, 'версия Electron должна быть закреплена');
});

test('собранный HTML существует и содержит интерфейс', (t) => {
    const htmlPath = path.join(__dirname, '..', 'dist-web', 'ops-agent-inventory.html');
    if (!fs.existsSync(htmlPath)) {
        t.skip('веб-версия не собрана: npm run build:web');
        return;
    }
    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.ok(html.includes('data-app-ready') || html.includes('OpsSchema'), 'в HTML должны быть встроены модули');
    assert.ok(!html.includes('/*__CSS__*/'), 'маркеры шаблона должны быть заменены');
    assert.ok(html.includes('--accent: #5B4BE0'), 'стили дизайна должны быть встроены');
});

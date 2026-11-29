'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const PACKAGE_PATH = path.join(__dirname, '..', 'package.json');

test('package.json без BOM, без Electron и со скриптами сборки', () => {
    const bytes = fs.readFileSync(PACKAGE_PATH);
    assert.notDeepEqual(
        Array.from(bytes.slice(0, 3)),
        [0xef, 0xbb, 0xbf],
        'в package.json попал BOM: инструменты не смогут его разобрать'
    );
    const parsed = JSON.parse(bytes.toString('utf8'));
    assert.equal(parsed.name, 'ops-agent-inventory-gui');
    assert.ok(parsed.scripts['build:web'], 'должен быть скрипт build:web');
    assert.ok(parsed.scripts['build:app'], 'должен быть скрипт build:app');
    assert.equal(parsed.devDependencies, undefined, 'Electron больше не нужен');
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
    assert.ok(html.includes('Content-Security-Policy'), 'браузерная версия должна нести мета-CSP');
});

test('HTML для Tauri собран без мета-CSP', (t) => {
    const htmlPath = path.join(__dirname, '..', 'dist-web', 'index.html');
    if (!fs.existsSync(htmlPath)) {
        t.skip('Tauri-версия не собрана: npm run build:web');
        return;
    }
    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.ok(!html.includes('Content-Security-Policy'), 'политику задаёт tauri.conf.json');
    assert.ok(html.includes('OpsNative'), 'нативный адаптер должен быть встроен');
});

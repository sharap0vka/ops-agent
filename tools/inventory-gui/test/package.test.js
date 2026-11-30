'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const PACKAGE_PATH = path.join(__dirname, '..', 'package.json');
const HTML_PATH = path.join(__dirname, '..', 'dist-web', 'ops-agent-inventory.html');
const TAURI_HTML_PATH = path.join(__dirname, '..', 'dist-web', 'index.html');

test('package.json без BOM, без Electron и со скриптами сборки', () => {
    const bytes = fs.readFileSync(PACKAGE_PATH);
    assert.notDeepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf], 'в package.json попал BOM');
    const parsed = JSON.parse(bytes.toString('utf8'));
    assert.equal(parsed.name, 'ops-agent-inventory-gui');
    assert.ok(parsed.scripts['build:web'], 'должен быть скрипт build:web');
    assert.ok(parsed.scripts['build:app'], 'должен быть скрипт build:app');
    assert.equal(parsed.devDependencies, undefined, 'Electron больше не нужен');
});

test('собранный HTML содержит интерфейс, новые токены и не содержит чекбоксов', (t) => {
    if (!fs.existsSync(HTML_PATH)) {
        t.skip('веб-версия не собрана: npm run build:web');
        return;
    }
    const html = fs.readFileSync(HTML_PATH, 'utf8');
    assert.ok(html.includes('data-app-ready') || html.includes('OpsSchema'), 'модули должны быть встроены');
    assert.ok(!html.includes('/*__CSS__*/'), 'маркеры шаблона должны быть заменены');
    assert.ok(html.includes('--accent: #2b6249'), 'зелёный акцент должен быть встроен');
    assert.ok(html.includes(':root[data-theme="dark"]'), 'тёмная тема должна быть встроена');
    assert.ok(html.includes('--canvas: #0c0d0b'), 'тёмный canvas должен быть встроен');
    assert.ok(html.includes('data-theme-value="dark"'), 'переключатель темы должен быть в разметке');
    assert.ok(html.includes('ops-agent-theme'), 'тема должна сохраняться в localStorage');
    assert.ok(html.includes('prefers-color-scheme'), 'системная тема должна учитываться');
    assert.ok(!html.includes('#5B4BE0'), 'старый фиолетовый акцент не должен остаться');
    assert.ok(!/type=["']checkbox["']/i.test(html), 'в интерфейсе не должно быть чекбоксов');
    assert.ok(html.includes('Content-Security-Policy'), 'браузерная версия должна нести мета-CSP');
});

test('HTML для Tauri собран без мета-CSP и содержит нативный адаптер', (t) => {
    if (!fs.existsSync(TAURI_HTML_PATH)) {
        t.skip('Tauri-версия не собрана: npm run build:web');
        return;
    }
    const html = fs.readFileSync(TAURI_HTML_PATH, 'utf8');
    assert.ok(!html.includes('Content-Security-Policy'), 'политику задаёт tauri.conf.json');
    assert.ok(html.includes('OpsNative'), 'нативный адаптер должен быть встроен');
    assert.ok(html.includes('OpsBrowser'), 'браузерный адаптер должен быть встроен');
    assert.ok(!/type=["']checkbox["']/i.test(html), 'в интерфейсе не должно быть чекбоксов');
});

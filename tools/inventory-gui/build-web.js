'use strict';

/**
 * Собирает интерфейс из одного шаблона в два файла:
 *   dist-web/ops-agent-inventory.html — для браузера, с мета-CSP;
 *   dist-web/index.html               — для Tauri, без мета-CSP (политику задаёт tauri.conf.json).
 *
 * Оба файла самодостаточны: CSS и JS встроены, внешних запросов нет.
 */

const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const CSP_META_RE = /[ \t]*<meta http-equiv="Content-Security-Policy"[\s\S]*?>\r?\n?/i;

function inject(template, marker, content) {
    const index = template.indexOf(marker);
    if (index === -1) throw new Error(`маркер не найден: ${marker}`);
    return template.slice(0, index) + content + template.slice(index + marker.length);
}

function build(template, fixture) {
    let html = template;
    html = inject(html, '/*__CSS__*/', read('web/styles.css'));
    html = inject(html, '//__SCHEMA__', read('src/schema.js'));
    html = inject(html, '//__YAML__', read('src/yaml.js'));
    html = inject(html, '//__VALIDATE__', read('src/validate.js'));
    html = inject(html, '//__MARKDOWN__', read('src/markdown.js'));
    html = inject(html, '//__LEGACY__', read('src/legacy.js'));
    html = inject(html, '//__CHECKS__', read('src/checks.js'));
    html = inject(html, '//__DIFF__', read('src/diff.js'));
    html = inject(html, '//__RENDER__', read('src/markdown-render.js'));
    html = inject(html, '//__NATIVE__', read('web/native.js'));
    html = inject(html, '//__BROWSER__', read('web/browser.js'));
    html = inject(html, '//__FIXTURE__', fixture ? read('web/fixture.js') : '');
    html = inject(html, '//__APP__', read('web/app.js'));
    return html;
}

const template = read('web/template.html');
const html = build(template, false);
const browserHtml = html;
const tauriHtml = html.replace(CSP_META_RE, '');

const outDir = path.join(root, 'dist-web');
fs.mkdirSync(outDir, { recursive: true });

const browserTarget = path.join(outDir, 'ops-agent-inventory.html');
fs.writeFileSync(browserTarget, browserHtml, 'utf8');

const tauriTarget = path.join(outDir, 'index.html');
fs.writeFileSync(tauriTarget, tauriHtml, 'utf8');

const fixtureHtml = build(template, true);
const fixtureTarget = path.join(outDir, 'fixture.html');
fs.writeFileSync(fixtureTarget, fixtureHtml, 'utf8');

console.log(`собрано: ${browserTarget} (${browserHtml.length} байт)`);
console.log(`собрано: ${tauriTarget} (${tauriHtml.length} байт)`);
console.log(`собрано: ${fixtureTarget} (${fixtureHtml.length} байт, только для скриншотов)`);

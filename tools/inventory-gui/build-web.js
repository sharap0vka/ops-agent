'use strict';

/**
 * Собирает один самодостаточный HTML-файл из шаблона, стилей и модулей.
 * Результат: dist-web/ops-agent-inventory.html — его можно копировать куда угодно
 * и открывать двойным щелчком в Chrome/Edge.
 */

const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function inject(template, marker, content) {
    const index = template.indexOf(marker);
    if (index === -1) throw new Error(`маркер не найден: ${marker}`);
    return template.slice(0, index) + content + template.slice(index + marker.length);
}

let html = read('web/template.html');
html = inject(html, '/*__CSS__*/', read('renderer/styles.css'));
html = inject(html, '//__SCHEMA__', read('src/schema.js'));
html = inject(html, '//__MARKDOWN__', read('src/markdown.js'));
html = inject(html, '//__VALIDATE__', read('src/validate.js'));
html = inject(html, '//__APP__', read('web/app.js'));

const outDir = path.join(root, 'dist-web');
fs.mkdirSync(outDir, { recursive: true });
const target = path.join(outDir, 'ops-agent-inventory.html');
fs.writeFileSync(target, html, 'utf8');
console.log(`собрано: ${target} (${html.length} байт)`);

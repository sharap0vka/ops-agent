'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { allowedRel, fileTitle, createBrowserAdapter } = require('../web/browser');

test('браузерный allowlist совпадает с нативным', () => {
    assert.equal(allowedRel('servers/inventory.yaml', true), true);
    assert.equal(allowedRel('RULES.md', true), true);
    assert.equal(allowedRel('AGENTS.md', true), true);
    assert.equal(allowedRel('README.md', true), false);
    assert.equal(allowedRel('README.md', false), true);
    assert.equal(allowedRel('servers/inventory.md', true), false);
    assert.equal(allowedRel('servers/inventory.md', false), true);
    assert.equal(allowedRel('playbooks/nginx-5xx.md', true), true);
    assert.equal(allowedRel('templates/report.md', true), true);
    assert.equal(allowedRel('reports/report.md', true), false);
    assert.equal(allowedRel('reports/report.md', false), true);
    assert.equal(allowedRel('../secret.md', false), false);
    assert.equal(allowedRel('playbooks/../secret.md', true), false);
    assert.equal(allowedRel('playbooks/.hidden.md', true), false);
});

test('проверка хоста в браузере недоступна и не ходит в сеть', async () => {
    const result = await createBrowserAdapter().checkHost('example.ru');
    assert.equal(result.ok, false);
    assert.equal(result.code, 'UNAVAILABLE');
});

test('fileTitle берёт первый заголовок', () => {
    assert.equal(fileTitle('# Плейбук\nтекст', 'fallback'), 'Плейбук');
    assert.equal(fileTitle('---\nfrontmatter\n---\n# Отчёт', 'fallback'), 'Отчёт');
    assert.equal(fileTitle('без заголовка', 'fallback'), 'fallback');
});

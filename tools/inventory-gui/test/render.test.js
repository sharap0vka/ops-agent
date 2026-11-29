'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { renderMarkdown, escapeHtml } = require('../src/markdown-render');

test('экранирует HTML и не исполняет вставки', () => {
    const html = renderMarkdown('# Заголовок\n\n<script>alert(1)</script>\n');
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(!html.includes('<script>'));
});

test('рендерит заголовки, списки и код', () => {
    const html = renderMarkdown('# Заголовок\n\n- один\n- два\n\n```sh\necho hi\n```\n');
    assert.match(html, /<h1>Заголовок<\/h1>/);
    assert.match(html, /<ul><li>один<\/li><li>два<\/li><\/ul>/);
    assert.match(html, /<pre class="md-code" data-lang="sh"><code>echo hi<\/code><\/pre>/);
});

test('frontmatter показывается отдельным блоком', () => {
    const html = renderMarkdown('---\ndate: 2026-11-29\ntags: [ops-report]\n---\n\n## Факты\n');
    assert.ok(html.includes('md-frontmatter'));
    assert.ok(html.includes('date: 2026-11-29'));
    assert.match(html, /<h2>Факты<\/h2>/);
});

test('escapeHtml экранирует кавычки', () => {
    assert.equal(escapeHtml('"x" & <y>'), '&quot;x&quot; &amp; &lt;y&gt;');
});

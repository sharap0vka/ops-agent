'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { diffLines, summary } = require('../src/diff');

test('одинаковый текст — только same', () => {
    const rows = diffLines('a\nb\n', 'a\nb\n');
    assert.ok(rows.every((row) => row.type === 'same'));
});

test('добавление и удаление строк', () => {
    const rows = diffLines('a\nb\nc\n', 'a\nc\nd\n');
    assert.deepEqual(summary(rows), { added: 1, removed: 1 });
    assert.ok(rows.some((row) => row.type === 'remove' && row.text === 'b'));
    assert.ok(rows.some((row) => row.type === 'add' && row.text === 'd'));
});

test('разные переводы строк нормализуются', () => {
    const rows = diffLines('a\r\nb', 'a\nb');
    assert.ok(rows.every((row) => row.type === 'same'));
});

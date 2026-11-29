'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { parse, serialize, todoCount, filledCount } = require('../src/yaml');
const { FIELDS, emptyServer } = require('../src/schema');

function fixture() {
    return [
        '# Реестр',
        'version: 1',
        'servers:',
        '  - name: web01',
        '    fqdn: "web01.example.ru"',
        '    roles: [web, db]',
        '    os: CentOS 9',
        '    ssh: "opsagent / 22 / ssh-agent"',
        '    site_url: "https://example.ru/"',
        '    nginx_access: /var/log/nginx/access.log',
        '    notes: "первая\\nвторая"',
        '    # ручной комментарий',
        '    custom_key: custom value',
        '',
        '  - name: db02',
        '    roles: "TODO(user): web, db"',
        '    os: "TODO(user): ОС"',
        '    # хвост записи',
        ''
    ].join('\n');
}

test('parse читает version, серверы, роли и TODO', () => {
    const doc = parse(fixture());
    assert.equal(doc.issues.length, 0, JSON.stringify(doc.issues));
    assert.equal(doc.version, 1);
    assert.deepEqual(doc.servers.map((server) => server.name), ['web01', 'db02']);
    assert.deepEqual(doc.servers[0].roles, ['web', 'db']);
    assert.equal(doc.servers[0].fields.fqdn, 'web01.example.ru');
    assert.equal(doc.servers[0].fields.notes, 'первая\nвторая');
    assert.equal(doc.servers[1].roles, null);
    assert.equal(doc.servers[1].fields.os, 'TODO(user): ОС');
});

test('незнакомые ключи и комментарии сохраняются', () => {
    const doc = parse(fixture());
    assert.ok(doc.servers[0].extra.some((line) => line.includes('custom_key')));
    assert.ok(doc.servers[0].extra.some((line) => line.includes('ручной комментарий')));
    const out = serialize(doc);
    assert.match(out, /custom_key: custom value/);
    assert.match(out, /# ручной комментарий/);
});

test('serialize → parse даёт то же содержимое', () => {
    const doc = parse(fixture());
    const out = serialize(doc);
    const again = parse(out);
    assert.equal(again.issues.length, 0, JSON.stringify(again.issues));
    assert.deepEqual(again.servers.map((server) => server.name), ['web01', 'db02']);
    assert.deepEqual(again.servers[0].roles, ['web', 'db']);
    assert.equal(again.servers[0].fields.notes, 'первая\nвторая');
    assert.equal(again.servers[1].roles, null);
});

test('BOM и CRLF сохраняются', () => {
    const text = `\ufeff${fixture().replace(/\n/g, '\r\n')}`;
    const doc = parse(text);
    assert.equal(doc.bom, true);
    assert.equal(doc.eol, '\r\n');
    const out = serialize(doc);
    assert.ok(out.startsWith('\ufeff'));
    assert.ok(out.includes('\r\n'));
});

test('todoCount и filledCount считают роли и поля', () => {
    const doc = parse(fixture());
    const server = doc.servers[0];
    assert.equal(todoCount(server), FIELDS.length - 7);
    assert.equal(filledCount(server), 7);
});

test('ошибки разбора: нет version, нет servers, вложенность', () => {
    assert.ok(parse('servers:\n  - name: a\n').issues.some((issue) => /version/.test(issue.message)));
    assert.ok(parse('version: 1\n').issues.some((issue) => /servers/.test(issue.message)));
    const nested = parse('version: 1\nservers:\n  - name: a\n    options:\n      nested: true\n');
    assert.ok(nested.issues.some((issue) => /вне записи|строка/.test(issue.message)) || nested.servers[0].extra.length > 0);
});

test('дубли имён видны', () => {
    const text = fixture().replace('  - name: db02', '  - name: web01');
    const doc = parse(text);
    assert.deepEqual(doc.duplicateNames, ['web01']);
});

test('пустая запись получает дефолтные TODO', () => {
    const doc = parse('version: 1\nservers:\n  - name: empty\n');
    assert.equal(doc.issues.length, 0);
    assert.equal(todoCount(doc.servers[0]), FIELDS.length);
    assert.equal(doc.servers[0].fields.notes, 'TODO(user): Примечания');
});

test('пустой сервер из схемы сериализуется', () => {
    const doc = { version: 1, preamble: [], servers: [emptyServer()], tail: [] };
    const out = serialize(doc);
    assert.match(out, /name: ""/);
    assert.match(out, /roles: "TODO\(user\): Роли"/);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { parse, serialize, todoCount } = require('../src/markdown');
const { FIELDS } = require('../src/schema');

const REAL_INVENTORY = path.join(__dirname, '..', '..', '..', 'ops-agent', 'servers', 'inventory.md');

function buildBlock(name, overrides = {}) {
    const lines = [`### ${name}`];
    for (const field of FIELDS) {
        const value = Object.prototype.hasOwnProperty.call(overrides, field.key)
            ? overrides[field.key]
            : `значение ${field.key}`;
        lines.push(`- ${field.label}: ${value}`);
    }
    return lines.join('\n');
}

function fixture() {
    return [
        '# Реестр серверов',
        '',
        '## Правила',
        '',
        '- Для каждого сервера одинаковый набор полей.',
        '',
        '## Серверы',
        '',
        buildBlock('web01'),
        '',
        buildBlock('db02'),
        '',
        '## Хвост',
        '',
        'текст после секции',
        ''
    ].join('\n');
}

test('parse находит секцию и оба сервера', () => {
    const doc = parse(fixture());
    assert.equal(doc.missingSection, false);
    assert.deepEqual(doc.servers.map((s) => s.name), ['web01', 'db02']);
    assert.equal(doc.servers[0].fields.name, 'значение name');
});

test('serialize возвращает файл байт-в-байт', () => {
    const original = fixture();
    const restored = serialize(parse(original));
    assert.equal(restored, original);
});

test('текст выше и ниже секции не меняется при правке поля', () => {
    const original = fixture();
    const doc = parse(original);
    doc.servers[0].fields.nginxAccess = '/var/log/new/access.log';
    const text = serialize(doc);
    assert.ok(text.startsWith(doc.head), 'начало файла сохранилось');
    assert.ok(text.trimEnd().endsWith('текст после секции'), 'хвост сохранился');
    assert.match(text, /- nginx access log: \/var\/log\/new\/access\.log/);
});

test('BOM и CRLF сохраняются', () => {
    const crlf = `\ufeff${fixture().replace(/\n/g, '\r\n')}`;
    const doc = parse(crlf);
    assert.equal(doc.bom, true);
    assert.equal(doc.eol, '\r\n');
    const out = serialize(doc);
    assert.ok(out.startsWith('\ufeff'));
    assert.ok(out.includes('\r\n'));
    assert.equal(parse(out).eol, '\r\n');
});

test('незнакомые строки блока сохраняются', () => {
    const original = fixture().replace(
        '- Примечания: значение notes',
        '- Примечания: значение notes\n- Дополнительное поле: своё'
    );
    const doc = parse(original);
    const out = serialize(doc);
    assert.match(out, /- Дополнительное поле: своё/);
});

test('отсутствие секции не маскируется', () => {
    const doc = parse('# Реестр\n\n### web01\n- Имя (hostname/FQDN): web01\n');
    assert.equal(doc.missingSection, true);
    assert.throws(() => serialize(doc), /нет секции/);
});

test('дубли имён видны', () => {
    const doubled = fixture().replace('## Хвост', `${buildBlock('web01')}\n\n## Хвост`);
    const doc = parse(doubled);
    assert.deepEqual(doc.duplicateNames, ['web01']);
});

test('TODO в кавычках считается незаполненным полем', () => {
    const doc = parse(fixture());
    doc.servers[0].fields.os = '`TODO(user): ОС`';
    const count = todoCount(doc.servers[0]);
    assert.equal(count, 1);
});

test('записи выше секции видны и не смешиваются с серверами', () => {
    const withOuter = fixture().replace('## Серверы', '### old01\n\n## Серверы');
    const doc = parse(withOuter);
    assert.deepEqual(doc.outerServers, ['old01']);
    assert.deepEqual(doc.servers.map((s) => s.name), ['web01', 'db02']);
});

test('реальный inventory.md разбирается и содержит секцию', () => {
    if (!fs.existsSync(REAL_INVENTORY)) return;
    const raw = fs.readFileSync(REAL_INVENTORY, 'utf8');
    const doc = parse(raw);
    assert.equal(doc.missingSection, false, 'секция ## Серверы должна быть');
    assert.ok(doc.servers.length >= 1, 'должен быть хотя бы один сервер');
    const restored = serialize(doc);
    assert.equal(restored, raw, 'round-trip реального файла без потерь');
});

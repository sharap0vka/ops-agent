'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { parse, LEGACY_FIELDS, todoCount } = require('../src/markdown');

function buildBlock(name, overrides = {}) {
    const lines = [`### ${name}`];
    for (const field of LEGACY_FIELDS) {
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
    assert.deepEqual(doc.servers.map((server) => server.name), ['web01', 'db02']);
    assert.equal(doc.servers[0].fields.fqdn, 'значение fqdn');
    assert.equal(doc.servers[0].fields.roles, 'значение roles');
});

test('незнакомые строки блока сохраняются', () => {
    const original = fixture().replace('- Примечания: значение notes', '- Примечания: значение notes\n- Дополнительное поле: своё');
    const doc = parse(original);
    assert.ok(doc.servers[0].extraLines.some((line) => line.includes('Дополнительное поле')));
});

test('отсутствие секции не маскируется', () => {
    const doc = parse('# Реестр\n\n### web01\n- Роли: web\n');
    assert.equal(doc.missingSection, true);
    assert.ok(doc.issues.some((issue) => /## Серверы/.test(issue.message)));
});

test('дубли имён видны', () => {
    const doubled = fixture().replace('## Хвост', `${buildBlock('web01')}\n\n## Хвост`);
    const doc = parse(doubled);
    assert.deepEqual(doc.duplicateNames, ['web01']);
});

test('записи выше секции видны и не смешиваются с серверами', () => {
    const withOuter = fixture().replace('## Серверы', '### old01\n\n## Серверы');
    const doc = parse(withOuter);
    assert.deepEqual(doc.outerServers, ['old01']);
    assert.deepEqual(doc.servers.map((server) => server.name), ['web01', 'db02']);
});

test('TODO в кавычках считается незаполненным полем', () => {
    const doc = parse(fixture());
    doc.servers[0].fields.os = '`TODO(user): ОС`';
    const count = todoCount(doc.servers[0]);
    assert.equal(count, 1);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { convert } = require('../src/legacy');
const { parse } = require('../src/yaml');
const { LEGACY_FIELDS } = require('../src/markdown');

function legacyFixture() {
    const labels = Object.fromEntries(LEGACY_FIELDS.map((field) => [field.key, field.label]));
    const lines = [
        '# Реестр серверов',
        '',
        '## Серверы',
        '',
        '### web01',
        `- ${labels.fqdn}: web01.example.ru`,
        `- ${labels.roles}: web, db`,
        `- ${labels.os}: CentOS 9`,
        `- ${labels.ssh}: opsagent / 22 / ssh-agent`,
        `- ${labels.siteUrl}: https://example.ru/`,
        `- ${labels.nginxAccess}: /var/log/nginx/access.log`,
        `- ${labels.notes}: основная площадка`,
        '',
        '### db02',
        `- ${labels.fqdn}: TODO(user): FQDN сервера`,
        `- ${labels.roles}: TODO(user): web, db`,
        `- ${labels.mysqlVersion}: 8.0.36`,
        `- ${labels.performanceSchema}: ON`,
        ''
    ];
    return lines.join('\n');
}

test('convert переносит поля, роли и TODO', () => {
    const result = convert(legacyFixture());
    assert.equal(result.missingSection, false);
    assert.equal(result.issues.length, 0, JSON.stringify(result.issues));
    const doc = parse(result.text);
    assert.equal(doc.issues.length, 0, JSON.stringify(doc.issues));
    assert.deepEqual(doc.servers.map((server) => server.name), ['web01', 'db02']);
    assert.deepEqual(doc.servers[0].roles, ['web', 'db']);
    assert.equal(doc.servers[0].fields.fqdn, 'web01.example.ru');
    assert.equal(doc.servers[0].fields.sshUser, 'opsagent');
    assert.equal(doc.servers[0].fields.sshPort, '22');
    assert.equal(doc.servers[0].fields.sshKeyPath, 'ssh-agent');
    assert.equal(doc.servers[0].fields.nginxAccess, '/var/log/nginx/access.log');
    assert.equal(doc.servers[1].roles, null);
    assert.equal(doc.servers[1].fields.mysqlVersion, '8.0.36');
    assert.equal(doc.servers[1].fields.performanceSchema, 'ON');
    assert.match(doc.servers[1].fields.fqdn, /TODO\(user\)/);
    assert.match(result.text, /version: 1/);
});

test('convert сохраняет лишние строки комментариями', () => {
    const text = legacyFixture().replace(
        '- Примечания: основная площадка',
        '- Примечания: основная площадка\n- Дополнительное поле: своё'
    );
    const result = convert(text);
    assert.match(result.text, /# Дополнительное поле: своё/);
});

test('convert без секции сообщает проблему', () => {
    const result = convert('# Реестр\n\n### web01\n- Роли: web\n');
    assert.equal(result.missingSection, true);
    assert.ok(result.issues.length > 0);
});

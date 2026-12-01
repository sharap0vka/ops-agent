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
    assert.equal(todoCount(server), 13);
    assert.equal(filledCount(server), 12);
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

test('пустая запись получает TODO, а не дефолты формы', () => {
    const doc = parse('version: 1\nservers:\n  - name: empty\n');
    assert.equal(doc.issues.length, 0);
    assert.equal(todoCount(doc.servers[0]), FIELDS.length - 1 - 3);
    assert.equal(doc.servers[0].fields.notes, 'TODO(user): Примечания');
    assert.equal(doc.servers[0].fields.os, 'TODO(user): ОС');
    assert.equal(doc.servers[0].fields.mysqlVersion, 'TODO(user): Версия MySQL/Percona');
    assert.deepEqual(doc.servers[0].fields.extraLogs, []);
});

test('стандартные пути логов подставляются вместо TODO(user)', () => {
    const doc = parse('version: 1\nservers:\n  - name: web01\n    nginx_access: "TODO(user): nginx access log"\n    php_error: ""\n');
    assert.equal(doc.issues.length, 0);
    assert.equal(doc.servers[0].fields.nginxAccess, '/var/log/nginx/access.log');
    assert.equal(doc.servers[0].fields.phpError, '/var/log/php/exception.log');
    // Поле без ключа в YAML тоже получает стандартный путь.
    assert.equal(doc.servers[0].fields.nginxError, '/var/log/nginx/error.log');
    const out = serialize(doc);
    assert.doesNotMatch(out, /nginx_access: "TODO/);
    assert.match(out, /nginx_access: \/var\/log\/nginx\/access\.log/);
    assert.match(out, /php_error: \/var\/log\/php\/exception\.log/);
});

test('нестандартный путь лога сохраняется как есть', () => {
    const doc = parse('version: 1\nservers:\n  - name: web01\n    nginx_access: /opt/site/logs/access.log\n');
    assert.equal(doc.servers[0].fields.nginxAccess, '/opt/site/logs/access.log');
    assert.match(serialize(doc), /nginx_access: \/opt\/site\/logs\/access\.log/);
});

test('дефолт не подставляется полям без defaultOnMissing', () => {
    const doc = parse('version: 1\nservers:\n  - name: web01\n    site_url: "TODO(user): URL сайта"\n');
    assert.equal(doc.servers[0].fields.siteUrl, 'TODO(user): URL сайта');
});

test('пустой сервер формы получает дефолты ОС и MySQL', () => {
    const server = emptyServer();
    assert.equal(server.fields.os, 'CentOS 9 (BitrixVM)');
    assert.equal(server.fields.mysqlVersion, '8.0');
    assert.deepEqual(server.fields.extraLogs, []);
});

test('пустой сервер из схемы сериализуется', () => {
    const doc = { version: 1, preamble: [], servers: [emptyServer()], tail: [] };
    const out = serialize(doc);
    assert.match(out, /name: ""/);
    assert.match(out, /roles: "TODO\(user\): Роли"/);
    assert.match(out, /extra_logs: \[\]/);
});

test('extra_logs читается и пишется inline-массивом', () => {
    const text = [
        'version: 1',
        'servers:',
        '  - name: web01',
        '    extra_logs: ["php-fpm = /var/log/php-fpm/error.log", "cron = /var/log/cron"]'
    ].join('\n');
    const doc = parse(text);
    assert.equal(doc.issues.length, 0, JSON.stringify(doc.issues));
    assert.deepEqual(doc.servers[0].fields.extraLogs, ['php-fpm = /var/log/php-fpm/error.log', 'cron = /var/log/cron']);
    const again = parse(serialize(doc));
    assert.deepEqual(again.servers[0].fields.extraLogs, doc.servers[0].fields.extraLogs);
});

test('extra_logs без знака равенства — ошибка разбора', () => {
    const doc = parse('version: 1\nservers:\n  - name: web01\n    extra_logs: ["php-fpm"]\n');
    assert.ok(doc.issues.some((issue) => /название = путь/.test(issue.message)));
});

test('старый ssh мигрирует в три ключа', () => {
    const doc = parse('version: 1\nservers:\n  - name: web01\n    ssh: "opsagent / 22 / ssh-agent"\n');
    assert.equal(doc.servers[0].fields.sshUser, 'opsagent');
    assert.equal(doc.servers[0].fields.sshPort, '22');
    assert.equal(doc.servers[0].fields.sshKeyPath, 'ssh-agent');
    const out = serialize(doc);
    assert.match(out, /ssh_user: opsagent/);
    assert.match(out, /ssh_port: "22"/);
    assert.match(out, /ssh_key_path: ssh-agent/);
    assert.doesNotMatch(out, /^    ssh:/m);
});

test('старый ssh из одной части заполняет только пользователя', () => {
    const doc = parse('version: 1\nservers:\n  - name: web01\n    ssh: opsagent\n');
    assert.equal(doc.servers[0].fields.sshUser, 'opsagent');
    assert.match(doc.servers[0].fields.sshPort, /TODO\(user\)/);
    assert.match(doc.servers[0].fields.sshKeyPath, /TODO\(user\)/);
});

test('старый ssh из двух частей различает порт и ключ', () => {
    const withPort = parse('version: 1\nservers:\n  - name: web01\n    ssh: "opsagent / 22"\n');
    assert.equal(withPort.servers[0].fields.sshPort, '22');
    const withKey = parse('version: 1\nservers:\n  - name: web01\n    ssh: "opsagent / ~/.ssh/id_ed25519"\n');
    assert.equal(withKey.servers[0].fields.sshKeyPath, '~/.ssh/id_ed25519');
});

test('старый ssh сохраняется комментарием, если есть новые ключи', () => {
    const doc = parse(
        'version: 1\nservers:\n  - name: web01\n    ssh: "opsagent / 22 / ssh-agent"\n    ssh_user: other\n'
    );
    assert.equal(doc.servers[0].fields.sshUser, 'other');
    assert.ok(doc.servers[0].extra.some((line) => /# ssh:/.test(line)));
});

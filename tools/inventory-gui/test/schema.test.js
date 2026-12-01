'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { fieldByKey, fieldVisible, groupVisible, visibleFields, DB_ROLES, WEB_ROLES } = require('../src/schema');

test('видимость полей по ролям', () => {
    const siteUrl = fieldByKey('siteUrl');
    const mysqlVersion = fieldByKey('mysqlVersion');
    assert.equal(fieldVisible(siteUrl, ['web']), true);
    assert.equal(fieldVisible(siteUrl, ['db']), false);
    assert.equal(fieldVisible(siteUrl, ['web', 'db']), true);
    assert.equal(fieldVisible(siteUrl, null), true);
    assert.equal(fieldVisible(siteUrl, []), true);
    assert.equal(fieldVisible(mysqlVersion, ['db']), true);
    assert.equal(fieldVisible(mysqlVersion, ['master']), true);
    assert.equal(fieldVisible(mysqlVersion, ['slave']), true);
    assert.equal(fieldVisible(mysqlVersion, ['web']), false);
    assert.equal(fieldVisible(mysqlVersion, ['tools']), false);
    assert.equal(groupVisible('mysql', ['web']), false);
    assert.equal(groupVisible('mysql', ['db']), true);
    assert.equal(groupVisible('web', ['db']), true);
    assert.ok(!visibleFields(['tools']).some((field) => field.key === 'mysqlVersion'));
    assert.ok(visibleFields(['db']).some((field) => field.key === 'mysqlVersion'));
});

test('роли по умолчанию для условных полей', () => {
    assert.deepEqual(WEB_ROLES, ['web']);
    assert.deepEqual(DB_ROLES, ['db', 'master', 'slave']);
});

test('стандартные пути логов объявлены значениями по умолчанию', () => {
    assert.equal(fieldByKey('nginxAccess').default, '/var/log/nginx/access.log');
    assert.equal(fieldByKey('nginxError').default, '/var/log/nginx/error.log');
    assert.equal(fieldByKey('phpError').default, '/var/log/php/exception.log');
    for (const key of ['nginxAccess', 'nginxError', 'phpError']) {
        assert.equal(fieldByKey(key).defaultOnMissing, true, key);
        assert.equal(fieldByKey(key).example, fieldByKey(key).default, key);
    }
    // Остальные поля без явного defaultOnMissing не подменяют TODO(user).
    assert.equal(fieldByKey('siteUrl').defaultOnMissing, undefined);
    assert.equal(fieldByKey('apacheAccess').defaultOnMissing, undefined);
});

test('подпись performance_schema объясняет, что это', () => {
    assert.match(fieldByKey('performanceSchema').label, /performance_schema/);
    assert.match(fieldByKey('performanceSchema').label, /диагностик/i);
});

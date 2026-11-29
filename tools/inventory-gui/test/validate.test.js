'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { validateServer, flattenNotes, isUnknown } = require('../src/validate');
const { FIELDS } = require('../src/schema');

function serverWith(overrides = {}, name = 'web01') {
    return {
        name,
        fields: Object.assign(
            Object.fromEntries(FIELDS.map((field) => [field.key, `TODO(user): ${field.label}`])),
            overrides
        ),
        extraLines: []
    };
}

test('TODO во всех полях — валидно', () => {
    const errors = validateServer(serverWith(), [serverWith()], 'web01');
    assert.deepEqual(errors, []);
});

test('пустое имя недопустимо', () => {
    const errors = validateServer(serverWith({}, ''), [], '');
    assert.ok(errors.some((e) => e.field === 'name'));
});

test('недопустимые символы в имени', () => {
    const errors = validateServer(serverWith({}, 'web 01'), [], 'web 01');
    assert.ok(errors.some((e) => /допустимы латиница/i.test(e.message)));
});

test('дубликат имени', () => {
    const errors = validateServer(serverWith({}, 'web01'), [serverWith({}, 'web01')], 'db02');
    assert.ok(errors.some((e) => /уже есть/.test(e.message)));
});

test('одно и то же имя при переименовании себя не конфликтует', () => {
    const errors = validateServer(serverWith({}, 'web01'), [serverWith({}, 'web01')], 'web01');
    assert.deepEqual(errors, []);
});

test('роль вне словаря', () => {
    const errors = validateServer(serverWith({ roles: 'web, cache' }), [], 'web01');
    assert.ok(errors.some((e) => e.field === 'roles'));
});

test('роли из словаря проходят', () => {
    const errors = validateServer(serverWith({ roles: 'web, db' }), [], 'web01');
    assert.deepEqual(errors, []);
});

test('TODO в ролях допустим', () => {
    const errors = validateServer(serverWith({ roles: 'TODO(user): web, db' }), [], 'web01');
    assert.deepEqual(errors, []);
});

test('перечисляемые поля проверяются только при реальном значении', () => {
    assert.ok(validateServer(serverWith({ modPhp: 'может быть' }), [], 'web01').some((e) => e.field === 'modPhp'));
    assert.deepEqual(validateServer(serverWith({ modPhp: 'да' }), [], 'web01'), []);
    assert.ok(
        validateServer(serverWith({ performanceSchema: 'включена' }), [], 'web01').some((e) => e.field === 'performanceSchema')
    );
    assert.deepEqual(validateServer(serverWith({ performanceSchema: 'ON' }), [], 'web01'), []);
    assert.ok(validateServer(serverWith({ mysqlVersion: '8.4' }), [], 'web01').some((e) => e.field === 'mysqlVersion'));
    assert.deepEqual(validateServer(serverWith({ mysqlVersion: '8.0.36' }), [], 'web01'), []);
});

test('секреты блокируются', () => {
    const errors = validateServer(serverWith({ ssh: 'opsagent / 22 / password=secret' }), [], 'web01');
    assert.ok(errors.some((e) => /секрет/i.test(e.message)));
});

test('упоминание password policy не блокирует сохранение', () => {
    assert.deepEqual(validateServer(serverWith({ notes: 'не забыть про password policy' }), [], 'web01'), []);
});

test('присваивание пароля в примечании блокируется', () => {
    const errors = validateServer(serverWith({ notes: 'пароль: password=hunter2' }), [], 'web01');
    assert.ok(errors.length > 0);
});

test('flattenNotes склеивает строки', () => {
    assert.equal(flattenNotes('первая\n\nвторая\n'), 'первая; вторая');
});

test('isUnknown понимает TODO в кавычках', () => {
    assert.equal(isUnknown('`TODO(user): ОС`'), true);
    assert.equal(isUnknown(''), true);
    assert.equal(isUnknown('CentOS 9'), false);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { validateServer, flattenNotes, isUnknown } = require('../src/validate');
const { FIELDS } = require('../src/schema');

function serverWith(overrides = {}, name = 'web01', roles = ['web']) {
    return {
        name,
        roles,
        fields: Object.assign(
            Object.fromEntries(FIELDS.filter((field) => field.kind !== 'roles').map((field) => [field.key, `TODO(user): ${field.label}`])),
            overrides
        ),
        extra: []
    };
}

test('TODO во всех полях — валидно', () => {
    const errors = validateServer(serverWith({}, 'web01', null), [serverWith({}, 'web01', null)], 'web01');
    assert.deepEqual(errors, []);
});

test('пустое имя недопустимо', () => {
    const errors = validateServer(serverWith({}, ''), [], '');
    assert.ok(errors.some((error) => error.field === 'name'));
});

test('недопустимые символы в имени', () => {
    const errors = validateServer(serverWith({}, 'web 01'), [], 'web 01');
    assert.ok(errors.some((error) => /допустимы латиница/i.test(error.message)));
});

test('дубликат имени', () => {
    const errors = validateServer(serverWith({}, 'web01'), [serverWith({}, 'web01')], 'db02');
    assert.ok(errors.some((error) => /уже есть/.test(error.message)));
});

test('одно и то же имя при переименовании себя не конфликтует', () => {
    const errors = validateServer(serverWith({}, 'web01'), [serverWith({}, 'web01')], 'web01');
    assert.deepEqual(errors, []);
});

test('роль вне словаря', () => {
    const errors = validateServer(serverWith({}, 'web01', ['web', 'cache']), [], 'web01');
    assert.ok(errors.some((error) => error.field === 'roles'));
});

test('роли из словаря проходят', () => {
    const errors = validateServer(serverWith({}, 'web01', ['web', 'db']), [], 'web01');
    assert.deepEqual(errors, []);
});

test('неизвестные роли допустимы', () => {
    const errors = validateServer(serverWith({}, 'web01', null), [], 'web01');
    assert.deepEqual(errors, []);
});

test('пустой массив ролей — ошибка', () => {
    const errors = validateServer(serverWith({}, 'web01', []), [], 'web01');
    assert.ok(errors.some((error) => error.field === 'roles'));
});

test('перечисляемые поля проверяются только при реальном значении', () => {
    assert.ok(validateServer(serverWith({ modPhp: 'может быть' }), [], 'web01').some((error) => error.field === 'modPhp'));
    assert.deepEqual(validateServer(serverWith({ modPhp: 'да' }), [], 'web01'), []);
    const dbServer = (overrides) => Object.assign(serverWith(overrides), { roles: ['db'] });
    assert.ok(
        validateServer(dbServer({ performanceSchema: 'включена' }), [], 'web01').some(
            (error) => error.field === 'performanceSchema'
        )
    );
    assert.deepEqual(validateServer(dbServer({ performanceSchema: 'ON' }), [], 'web01'), []);
    assert.deepEqual(validateServer(dbServer({ mysqlVersion: '8.4' }), [], 'web01'), []);
    assert.deepEqual(validateServer(dbServer({ mysqlVersion: '8.0.36' }), [], 'web01'), []);
    assert.ok(validateServer(dbServer({ mysqlVersion: '5.6' }), [], 'web01').some((error) => error.field === 'mysqlVersion'));
});

test('скрытые по роли поля не проверяются', () => {
    // У сервера без роли базы секция MySQL спрятана — её значения не блокируют сохранение.
    assert.deepEqual(validateServer(serverWith({ mysqlVersion: '5.6', performanceSchema: 'включена' }, 'web01', ['web']), [], 'web01'), []);
    // У сервера без роли web поле URL спрятано.
    assert.deepEqual(validateServer(serverWith({ siteUrl: 'dixy.ru' }, 'db02', ['db']), [], 'db02'), []);
    // master/slave — тоже роли базы.
    assert.ok(
        validateServer(serverWith({ mysqlVersion: '5.6' }, 'db02', ['slave']), [], 'db02').some(
            (error) => error.field === 'mysqlVersion'
        )
    );
});

test('видимые поля по-прежнему проверяются', () => {
    assert.ok(validateServer(serverWith({ siteUrl: 'dixy.ru' }, 'web01', ['web']), [], 'web01').some((error) => error.field === 'siteUrl'));
    // Роли не выбраны — считаем, что поля ещё могут понадобиться, и проверяем.
    assert.ok(validateServer(serverWith({ siteUrl: 'dixy.ru' }, 'web01', null), [], 'web01').some((error) => error.field === 'siteUrl'));
});

test('порт SSH, URL и дополнительные логи проверяются', () => {
    assert.deepEqual(validateServer(serverWith({ sshPort: '22' }), [], 'web01'), []);
    assert.ok(validateServer(serverWith({ sshPort: '70000' }), [], 'web01').some((error) => error.field === 'sshPort'));
    assert.deepEqual(validateServer(serverWith({ siteUrl: 'https://dixy.ru' }), [], 'web01'), []);
    assert.ok(validateServer(serverWith({ siteUrl: 'dixy.ru' }), [], 'web01').some((error) => error.field === 'siteUrl'));
    assert.ok(
        validateServer(serverWith({ extraLogs: [{ label: 'php-fpm', path: '' }] }), [], 'web01').some(
            (error) => error.field === 'extraLogs'
        )
    );
});

test('секреты блокируются', () => {
    const errors = validateServer(serverWith({ sshKeyPath: 'password=secret' }), [], 'web01');
    assert.ok(errors.some((error) => /секрет/i.test(error.message)));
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

test('isUnknown понимает TODO, null и пустой массив', () => {
    assert.equal(isUnknown('`TODO(user): ОС`'), true);
    assert.equal(isUnknown(''), true);
    assert.equal(isUnknown(null), true);
    assert.equal(isUnknown([]), true);
    assert.equal(isUnknown(['web']), false);
    assert.equal(isUnknown('CentOS 9'), false);
});

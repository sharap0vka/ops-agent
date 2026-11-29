'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { createNative, normalizeError } = require('../web/native.js');

function withInvoke(handler) {
    const calls = [];
    const invoke = async (command, args) => {
        calls.push({ command, args });
        return handler(command, args);
    };
    return { native: createNative(invoke), calls };
}

test('вызовы команд идут с ожидаемыми аргументами', async () => {
    const { native, calls } = withInvoke((command) => {
        if (command === 'init_config') return { config: { lastPath: 'C:\\repo\\inventory.md' } };
        if (command === 'pick_file') return null;
        if (command === 'get_config') return { lastPath: null };
        if (command === 'set_config') return { lastPath: 'C:\\repo\\inventory.md' };
        if (command === 'read_inventory') return { path: 'C:\\repo\\inventory.md', text: 'x', hash: 'h' };
        if (command === 'write_inventory') return { ok: true, hash: 'h2', backupPath: 'C:\\repo\\inventory.md.bak-1' };
        throw new Error(`неожиданная команда: ${command}`);
    });

    await native.init();
    await native.pickFile();
    await native.getConfig();
    await native.setConfig({ lastPath: 'C:\\repo\\inventory.md' });
    await native.readInventory('C:\\repo\\inventory.md');
    await native.writeInventory({ filePath: 'C:\\repo\\inventory.md', text: 'x', expectedHash: 'h', force: false });

    assert.deepEqual(
        calls.map((call) => call.command),
        ['init_config', 'pick_file', 'get_config', 'set_config', 'read_inventory', 'write_inventory']
    );
    assert.deepEqual(calls[3].args, { patch: { lastPath: 'C:\\repo\\inventory.md' } });
    assert.deepEqual(calls[4].args, { path: 'C:\\repo\\inventory.md' });
    assert.deepEqual(calls[5].args, {
        payload: { filePath: 'C:\\repo\\inventory.md', text: 'x', expectedHash: 'h', force: false }
    });
});

test('чтение возвращает текст и хеш', async () => {
    const { native } = withInvoke(() => ({ path: '/tmp/inventory.md', text: 'текст', hash: 'abc' }));
    const result = await native.readInventory('/tmp/inventory.md');
    assert.deepEqual(result, { ok: true, path: '/tmp/inventory.md', text: 'текст', hash: 'abc' });
});

test('ошибка чтения превращается в ok:false', async () => {
    const { native } = withInvoke(() => {
        throw new Error('файл не найден');
    });
    const result = await native.readInventory('/tmp/missing.md');
    assert.equal(result.ok, false);
    assert.equal(result.code, 'READ_FAILED');
    assert.equal(result.message, 'файл не найден');
});

test('конфликт сохранения передаётся без искажения', async () => {
    const { native } = withInvoke(() => ({ ok: false, code: 'CONFLICT', hash: 'current' }));
    const result = await native.writeInventory({ filePath: 'x', text: 'y', expectedHash: 'old' });
    assert.deepEqual(result, { ok: false, code: 'CONFLICT', hash: 'current' });
});

test('ошибка записи превращается в ok:false', async () => {
    const { native } = withInvoke(() => {
        throw 'нет доступа';
    });
    const result = await native.writeInventory({ filePath: 'x', text: 'y', expectedHash: 'old' });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'WRITE_FAILED');
    assert.equal(result.message, 'нет доступа');
});

test('normalizeError понимает строку и объект', () => {
    assert.equal(normalizeError('беда'), 'беда');
    assert.equal(normalizeError(new Error('беда')), 'беда');
    assert.equal(normalizeError(null), 'null');
});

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

test('вызовы команд каталога идут с ожидаемыми аргументами', async () => {
    const { native, calls } = withInvoke((command, args) => {
        if (command === 'init_config') return { config: { lastRoot: 'C:\\repo\\ops-agent' } };
        if (command === 'pick_catalog') return null;
        if (command === 'scan_catalog') return { root: 'C:\\repo\\ops-agent', files: [] };
        if (command === 'read_catalog_file') return { path: 'C:\\repo\\ops-agent\\RULES.md', rel: 'RULES.md', text: 'x', hash: 'h', modified: 1 };
        if (command === 'write_catalog_file') return { ok: true, hash: 'h2', backupPath: 'C:\\repo\\ops-agent\\RULES.md.bak-1' };
        if (command === 'list_catalog_backups') return [{ name: 'RULES.md.bak-1', bytes: 1, modified: 1 }];
        if (command === 'read_catalog_backup') return 'old';
        if (command === 'read_legacy_inventory') return 'legacy';
        if (command === 'check_host') return { host: args.host, resolved: true, addresses: ['10.0.0.1'], ping: true, rttMs: 4 };
        if (command === 'get_diagnostics') return { version: '0.1.0' };
        throw new Error(`неожиданная команда: ${command}`);
    });

    await native.init();
    await native.pickCatalog();
    await native.scanCatalog('C:\\repo\\ops-agent');
    await native.readCatalogFile('C:\\repo\\ops-agent', 'RULES.md');
    await native.writeCatalogFile({
        root: 'C:\\repo\\ops-agent',
        rel: 'RULES.md',
        text: 'x',
        expectedHash: 'h',
        force: false
    });
    await native.listCatalogBackups('C:\\repo\\ops-agent', 'RULES.md');
    await native.readCatalogBackup('C:\\repo\\ops-agent', 'RULES.md', 'RULES.md.bak-1');
    await native.readLegacyInventory('C:\\repo\\ops-agent');
    const host = await native.checkHost('srv-pd-tst-dca.dixy.local');
    await native.getDiagnostics();
    assert.equal(host.ok, true);
    assert.equal(host.resolved, true);

    assert.deepEqual(
        calls.map((call) => call.command),
        [
            'init_config',
            'pick_catalog',
            'scan_catalog',
            'read_catalog_file',
            'write_catalog_file',
            'list_catalog_backups',
            'read_catalog_backup',
            'read_legacy_inventory',
            'check_host',
            'get_diagnostics'
        ]
    );
    assert.deepEqual(calls[8].args, { host: 'srv-pd-tst-dca.dixy.local' });
    assert.deepEqual(calls[2].args, { root: 'C:\\repo\\ops-agent' });
    assert.deepEqual(calls[3].args, { root: 'C:\\repo\\ops-agent', rel: 'RULES.md' });
    assert.deepEqual(calls[4].args, {
        payload: {
            root: 'C:\\repo\\ops-agent',
            rel: 'RULES.md',
            text: 'x',
            expectedHash: 'h',
            force: false
        }
    });
});

test('чтение возвращает текст и хеш', async () => {
    const { native } = withInvoke(() => ({ path: 'x', rel: 'RULES.md', text: 'текст', hash: 'abc', modified: 7 }));
    const result = await native.readCatalogFile('/root', 'RULES.md');
    assert.deepEqual(result, { ok: true, path: 'x', rel: 'RULES.md', text: 'текст', hash: 'abc', modified: 7 });
});

test('ошибка чтения превращается в ok:false', async () => {
    const { native } = withInvoke(() => {
        throw new Error('файл не найден');
    });
    const result = await native.readCatalogFile('/root', 'missing.md');
    assert.equal(result.ok, false);
    assert.equal(result.code, 'READ_FAILED');
    assert.equal(result.message, 'файл не найден');
});

test('конфликт сохранения передаётся без искажения', async () => {
    const { native } = withInvoke(() => ({ ok: false, code: 'CONFLICT', hash: 'current' }));
    const result = await native.writeCatalogFile({ root: 'x', rel: 'RULES.md', text: 'y', expectedHash: 'old' });
    assert.deepEqual(result, { ok: false, code: 'CONFLICT', hash: 'current' });
});

test('ошибка записи превращается в ok:false', async () => {
    const { native } = withInvoke(() => {
        throw 'нет доступа';
    });
    const result = await native.writeCatalogFile({ root: 'x', rel: 'RULES.md', text: 'y', expectedHash: 'old' });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'WRITE_FAILED');
    assert.equal(result.message, 'нет доступа');
});

test('normalizeError понимает строку и объект', () => {
    assert.equal(normalizeError('беда'), 'беда');
    assert.equal(normalizeError(new Error('беда')), 'беда');
    assert.equal(normalizeError(null), 'null');
});

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { readInventory, writeInventory, listBackups, sha256 } = require('../src/save');

function withTempDir(fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-save-'));
    try {
        return fn(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

test('чтение возвращает текст и хеш', () => {
    withTempDir((dir) => {
        const file = path.join(dir, 'inventory.md');
        fs.writeFileSync(file, 'текст', 'utf8');
        const result = readInventory(file);
        assert.equal(result.text, 'текст');
        assert.equal(result.hash, sha256('текст'));
    });
});

test('запись с верным хешем создаёт бэкап и обновляет файл', () => {
    withTempDir((dir) => {
        const file = path.join(dir, 'inventory.md');
        fs.writeFileSync(file, 'старое', 'utf8');
        const { hash } = readInventory(file);
        const result = writeInventory(file, 'новое', hash);
        assert.equal(result.ok, true);
        assert.equal(fs.readFileSync(file, 'utf8'), 'новое');
        assert.equal(listBackups(file).length, 1);
        assert.equal(fs.readFileSync(listBackups(file)[0], 'utf8'), 'старое');
    });
});

test('конфликт не перезаписывает файл', () => {
    withTempDir((dir) => {
        const file = path.join(dir, 'inventory.md');
        fs.writeFileSync(file, 'старое', 'utf8');
        const staleHash = sha256('что-то другое');
        const result = writeInventory(file, 'новое', staleHash);
        assert.equal(result.ok, false);
        assert.equal(result.code, 'CONFLICT');
        assert.equal(fs.readFileSync(file, 'utf8'), 'старое');
        assert.equal(listBackups(file).length, 0);
    });
});

test('force перезаписывает при конфликте', () => {
    withTempDir((dir) => {
        const file = path.join(dir, 'inventory.md');
        fs.writeFileSync(file, 'старое', 'utf8');
        const result = writeInventory(file, 'новое', sha256('устаревший'), { force: true });
        assert.equal(result.ok, true);
        assert.equal(fs.readFileSync(file, 'utf8'), 'новое');
    });
});

test('временных файлов после записи не остаётся', () => {
    withTempDir((dir) => {
        const file = path.join(dir, 'inventory.md');
        fs.writeFileSync(file, 'старое', 'utf8');
        writeInventory(file, 'новое', readInventory(file).hash);
        const leftovers = fs.readdirSync(dir).filter((name) => name.startsWith('.inventory.tmp-'));
        assert.deepEqual(leftovers, []);
    });
});

test('старые бэкапы удаляются, остаётся не больше пяти', () => {
    withTempDir((dir) => {
        const file = path.join(dir, 'inventory.md');
        fs.writeFileSync(file, 'старт', 'utf8');
        for (let i = 0; i < 8; i += 1) {
            const { hash } = readInventory(file);
            writeInventory(file, `версия ${i}`, hash);
        }
        assert.ok(listBackups(file).length <= 5, `бэкапов: ${listBackups(file).length}`);
    });
});

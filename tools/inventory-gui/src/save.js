'use strict';

/**
 * Чтение и безопасная запись реестра.
 * Чистый Node: используется и в main-процессе Electron, и в тестах.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_BACKUPS = 5;

function sha256(text) {
    return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function timestamp() {
    return new Date().toISOString().replace(/[:.]/g, '-');
}

function readInventory(filePath) {
    const target = path.resolve(filePath);
    const text = fs.readFileSync(target, 'utf8');
    return { ok: true, path: target, text, hash: sha256(text) };
}

function backupPrefix(filePath) {
    return `${path.basename(filePath)}.bak-`;
}

function listBackups(filePath) {
    const dir = path.dirname(path.resolve(filePath));
    const prefix = backupPrefix(filePath);
    return fs
        .readdirSync(dir)
        .filter((name) => name.startsWith(prefix))
        .sort()
        .reverse()
        .map((name) => path.join(dir, name));
}

function pruneBackups(filePath, keep = MAX_BACKUPS) {
    const stale = listBackups(filePath).slice(keep);
    for (const file of stale) {
        try {
            fs.unlinkSync(file);
        } catch {
            /* резервная копия могла исчезнуть — не повод падать */
        }
    }
    return stale.length;
}

function writeInventory(filePath, text, expectedHash, options = {}) {
    const target = path.resolve(filePath);
    const current = fs.readFileSync(target, 'utf8');
    const currentHash = sha256(current);

    if (!options.force && expectedHash && currentHash !== expectedHash) {
        return { ok: false, code: 'CONFLICT', hash: currentHash };
    }

    const backupPath = `${target}.bak-${timestamp()}`;
    fs.copyFileSync(target, backupPath);
    pruneBackups(target, options.keepBackups || MAX_BACKUPS);

    const tmp = path.join(path.dirname(target), `.inventory.tmp-${process.pid}-${Date.now()}`);
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, target);

    return { ok: true, hash: sha256(text), backupPath };
}

module.exports = { sha256, readInventory, writeInventory, listBackups, pruneBackups, MAX_BACKUPS };

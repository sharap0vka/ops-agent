(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsBrowser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    /**
     * Браузерный адаптер каталога на File System Access API.
     * Настольная версия использует нативный слой; этот модуль — резервный путь.
     */

    const INVENTORY_REL = 'servers/inventory.yaml';
    const LEGACY_REL = 'servers/inventory.md';

    function normalizeRel(rel) {
        return String(rel || '').replace(/\\/g, '/');
    }

    function safeFileName(name) {
        return Boolean(name) && !name.startsWith('.') && !name.includes('/') && !name.includes('\\') && name.endsWith('.md');
    }

    function allowedRel(rel, forWrite) {
        const value = normalizeRel(rel);
        if (!value || value.startsWith('/') || value.includes('..') || value.includes(':')) return false;
        if (value === INVENTORY_REL || value === 'RULES.md' || value === 'AGENTS.md') return true;
        if (value === 'README.md' || value === LEGACY_REL) return !forWrite;
        if (value.startsWith('playbooks/')) return safeFileName(value.slice('playbooks/'.length));
        if (value.startsWith('templates/')) return safeFileName(value.slice('templates/'.length));
        if (value.startsWith('reports/')) return !forWrite && safeFileName(value.slice('reports/'.length));
        return false;
    }

    async function hashText(text) {
        if (window.crypto && window.crypto.subtle) {
            const bytes = new TextEncoder().encode(text);
            const digest = await window.crypto.subtle.digest('SHA-256', bytes);
            return Array.from(new Uint8Array(digest))
                .map((byte) => byte.toString(16).padStart(2, '0'))
                .join('');
        }
        let hash = 0;
        for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
        return String(hash);
    }

    async function getDir(handle, name) {
        try {
            return await handle.getDirectoryHandle(name, { create: false });
        } catch {
            return null;
        }
    }

    async function resolveFile(handle, rel, create) {
        const value = normalizeRel(rel);
        const parts = value.split('/').filter(Boolean);
        if (parts.length === 0) throw new Error('пустой путь');
        let dir = handle;
        for (let i = 0; i < parts.length - 1; i += 1) {
            dir = await dir.getDirectoryHandle(parts[i], { create: false });
        }
        return dir.getFileHandle(parts[parts.length - 1], { create: Boolean(create) });
    }

    function fileTitle(text, fallback) {
        for (const line of String(text || '').split(/\r?\n/).slice(0, 40)) {
            if (line.startsWith('# ')) {
                const title = line.slice(2).trim();
                if (title) return title;
            }
        }
        return fallback;
    }

    async function readFile(handle, rel) {
        const fileHandle = await resolveFile(handle, rel, false);
        const file = await fileHandle.getFile();
        const text = await file.text();
        return { text, hash: await hashText(text), modified: Math.floor(file.lastModified / 1000), fileHandle };
    }

    async function collectScripts(dir, prefix, out) {
        if (!dir) return;
        const entries = [];
        for await (const entry of dir.values()) entries.push(entry);
        entries.sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
            const rel = `${prefix}/${entry.name}`;
            if (entry.kind === 'directory') await collectScripts(entry, rel, out);
            else if (entry.kind === 'file') out.push(rel);
        }
    }

    function createBrowserAdapter() {
        return {
            kind: 'browser',
            available: true,
            canBackup: false,
            async pickCatalog() {
                if (typeof window.showDirectoryPicker !== 'function') return null;
                try {
                    return await window.showDirectoryPicker({ mode: 'readwrite' });
                } catch (error) {
                    if (error && error.name === 'AbortError') return null;
                    throw error;
                }
            },
            async scanCatalog(handle) {
                if (!handle) return { ok: false, code: 'NO_DIR', message: 'каталог не выбран' };
                const files = [];
                const push = async (rel, kind) => {
                    try {
                        const read = await readFile(handle, rel);
                        const fallback = rel.split('/').pop().replace(/\.md$/, '');
                        files.push({
                            rel,
                            kind,
                            title: fileTitle(read.text, fallback),
                            bytes: new Blob([read.text]).size,
                            modified: read.modified
                        });
                    } catch {
                        /* файла нет — это нормально */
                    }
                };
                await push(INVENTORY_REL, 'inventory');
                await push('RULES.md', 'instructions');
                await push('AGENTS.md', 'instructions');
                await push('README.md', 'readme');
                for (const [dirName, kind] of [
                    ['playbooks', 'playbook'],
                    ['templates', 'template']
                ]) {
                    const dir = await getDir(handle, dirName);
                    if (!dir) continue;
                    const names = [];
                    for await (const entry of dir.values()) {
                        if (entry.kind === 'file' && safeFileName(entry.name)) names.push(entry.name);
                    }
                    names.sort();
                    for (const name of names) await push(`${dirName}/${name}`, kind);
                }
                const scripts = [];
                await collectScripts(await getDir(handle, 'scripts'), 'scripts', scripts);
                let hasInventory = false;
                try {
                    await resolveFile(handle, INVENTORY_REL, false);
                    hasInventory = true;
                } catch {
                    hasInventory = false;
                }
                let legacyInventory = false;
                try {
                    await resolveFile(handle, LEGACY_REL, false);
                    legacyInventory = true;
                } catch {
                    legacyInventory = false;
                }
                return {
                    ok: true,
                    root: handle.name,
                    name: handle.name,
                    has_inventory: hasInventory,
                    legacy_inventory: legacyInventory,
                    files,
                    scripts
                };
            },
            async readCatalogFile(handle, rel) {
                if (!allowedRel(rel, false)) {
                    return { ok: false, code: 'READ_FAILED', message: `путь не разрешён: ${rel}` };
                }
                try {
                    const result = await readFile(handle, rel);
                    return { ok: true, rel, text: result.text, hash: result.hash, modified: result.modified };
                } catch (error) {
                    return { ok: false, code: 'READ_FAILED', message: String(error && error.message ? error.message : error) };
                }
            },
            async writeCatalogFile({ handle, rel, text, expectedHash, force, create }) {
                if (!allowedRel(rel, true)) {
                    return { ok: false, code: 'WRITE_FAILED', message: `путь не разрешён: ${rel}` };
                }
                try {
                    const fileHandle = await resolveFile(handle, rel, Boolean(create));
                    const file = await fileHandle.getFile();
                    const current = await file.text();
                    const currentHash = await hashText(current);
                    if (!force && expectedHash && currentHash !== expectedHash) {
                        return { ok: false, code: 'CONFLICT', hash: currentHash };
                    }
                    const writable = await fileHandle.createWritable();
                    await writable.write(text);
                    await writable.close();
                    return { ok: true, hash: await hashText(text) };
                } catch (error) {
                    return { ok: false, code: 'WRITE_FAILED', message: String(error && error.message ? error.message : error) };
                }
            },
            async listCatalogBackups() {
                return { ok: true, backups: [] };
            },
            async readCatalogBackup() {
                return { ok: false, code: 'BACKUP_FAILED', message: 'в браузере резервные копии недоступны' };
            },
            async checkHost() {
                return {
                    ok: false,
                    code: 'UNAVAILABLE',
                    message: 'Проверка доступна только в настольной версии'
                };
            },
            async readLegacyInventory(handle) {
                const result = await this.readCatalogFile(handle, LEGACY_REL);
                return result.ok ? { ok: true, text: result.text } : result;
            },
            async pickInventoryFile() {
                if (typeof window.showOpenFilePicker !== 'function') return null;
                try {
                    const [handle] = await window.showOpenFilePicker({
                        types: [{ description: 'YAML', accept: { 'application/yaml': ['.yaml'] } }],
                        multiple: false
                    });
                    return { kind: 'file', handle, name: handle.name };
                } catch (error) {
                    if (error && error.name === 'AbortError') return null;
                    throw error;
                }
            },
            async readInventoryFile(handle) {
                const file = await handle.getFile();
                const text = await file.text();
                return { ok: true, text, hash: await hashText(text), name: file.name };
            },
            async writeInventoryFile(handle, text, expectedHash, force) {
                const file = await handle.getFile();
                const current = await file.text();
                const currentHash = await hashText(current);
                if (!force && expectedHash && currentHash !== expectedHash) {
                    return { ok: false, code: 'CONFLICT', hash: currentHash };
                }
                const writable = await handle.createWritable();
                await writable.write(text);
                await writable.close();
                return { ok: true, hash: await hashText(text) };
            }
        };
    }

    return { createBrowserAdapter, allowedRel, hashText, fileTitle, INVENTORY_REL, LEGACY_REL };
});

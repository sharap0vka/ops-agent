(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else {
        root.OpsNativeFactory = api;
        const tauri = root.__TAURI__;
        if (tauri && tauri.core && typeof tauri.core.invoke === 'function') {
            root.OpsNative = api.createNative((command, args) => tauri.core.invoke(command, args));
        }
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    /**
     * Мост между интерфейсом и нативным слоем Tauri.
     * В браузере не подключается: window.OpsNative остаётся undefined.
     */

    function normalizeError(error) {
        if (typeof error === 'string') return error;
        if (error && typeof error.message === 'string') return error.message;
        return String(error);
    }

    function createNative(invoke) {
        const call = (command, args) => invoke(command, args);

        return {
            available: true,
            init: () => call('init_config'),
            getConfig: () => call('get_config'),
            setConfig: (patch) => call('set_config', { patch }),
            getDiagnostics: () => call('get_diagnostics'),
            checkHost: async (host) => {
                try {
                    const result = await call('check_host', { host });
                    return Object.assign({ ok: true }, result);
                } catch (error) {
                    return { ok: false, code: 'CHECK_FAILED', message: normalizeError(error) };
                }
            },
            pickCatalog: () => call('pick_catalog'),
            scanCatalog: async (root) => {
                try {
                    return await call('scan_catalog', { root });
                } catch (error) {
                    return { ok: false, code: 'SCAN_FAILED', message: normalizeError(error) };
                }
            },
            readCatalogFile: async (root, rel) => {
                try {
                    const result = await call('read_catalog_file', { root, rel });
                    return {
                        ok: true,
                        path: result.path,
                        rel: result.rel,
                        text: result.text,
                        hash: result.hash,
                        modified: result.modified
                    };
                } catch (error) {
                    return { ok: false, code: 'READ_FAILED', message: normalizeError(error) };
                }
            },
            writeCatalogFile: async (payload) => {
                try {
                    const result = await call('write_catalog_file', { payload });
                    if (result && typeof result === 'object') return result;
                    return { ok: false, code: 'WRITE_FAILED', message: 'пустой ответ нативного слоя' };
                } catch (error) {
                    return { ok: false, code: 'WRITE_FAILED', message: normalizeError(error) };
                }
            },
            listCatalogBackups: async (root, rel) => {
                try {
                    const backups = await call('list_catalog_backups', { root, rel });
                    return { ok: true, backups: Array.isArray(backups) ? backups : [] };
                } catch (error) {
                    return { ok: false, code: 'BACKUP_FAILED', message: normalizeError(error), backups: [] };
                }
            },
            readCatalogBackup: async (root, rel, name) => {
                try {
                    const text = await call('read_catalog_backup', { root, rel, name });
                    return { ok: true, text };
                } catch (error) {
                    return { ok: false, code: 'BACKUP_FAILED', message: normalizeError(error) };
                }
            },
            readLegacyInventory: async (root) => {
                try {
                    const text = await call('read_legacy_inventory', { root });
                    return { ok: true, text };
                } catch (error) {
                    return { ok: false, code: 'READ_FAILED', message: normalizeError(error) };
                }
            }
        };
    }

    return { createNative, normalizeError };
});

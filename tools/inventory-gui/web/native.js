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
            pickFile: () => call('pick_file'),
            readInventory: async (filePath) => {
                try {
                    const result = await call('read_inventory', { path: filePath });
                    return { ok: true, path: result.path, text: result.text, hash: result.hash };
                } catch (error) {
                    return { ok: false, code: 'READ_FAILED', message: normalizeError(error) };
                }
            },
            writeInventory: async (payload) => {
                try {
                    const result = await call('write_inventory', { payload });
                    if (result && typeof result === 'object') return result;
                    return { ok: false, code: 'WRITE_FAILED', message: 'пустой ответ нативного слоя' };
                } catch (error) {
                    return { ok: false, code: 'WRITE_FAILED', message: normalizeError(error) };
                }
            }
        };
    }

    return { createNative, normalizeError };
});

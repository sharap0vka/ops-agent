'use strict';

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

const { readInventory, writeInventory } = require('./src/save');
const { parse, serialize } = require('./src/markdown');
const { FIELDS, GROUPS, ROLES } = require('./src/schema');
const { validateServer } = require('./src/validate');

let mainWindow = null;

/* Диагностический журнал запуска: если окно не открылось, причина будет здесь. */
function startupLog(message) {
    try {
        const dir = app.getPath('userData');
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, 'startup.log');
        const line = `${new Date().toISOString()} ${message}\n`;
        fs.appendFileSync(file, line, 'utf8');
        const stat = fs.statSync(file);
        if (stat.size > 256 * 1024) {
            const tail = fs.readFileSync(file, 'utf8').split('\n').slice(-200).join('\n');
            fs.writeFileSync(file, tail, 'utf8');
        }
    } catch {
        /* журнал не должен мешать запуску */
    }
}

process.on('uncaughtException', (error) => {
    startupLog(`uncaughtException: ${error && error.stack ? error.stack : error}`);
});
process.on('unhandledRejection', (reason) => {
    startupLog(`unhandledRejection: ${reason && reason.stack ? reason.stack : reason}`);
});

startupLog(`start electron=${process.versions.electron} node=${process.versions.node} argv=${JSON.stringify(process.argv)}`);

/* Простая форма не нуждается в GPU; на защищённых машинах GPU-процесс часто и роняет окно. */
try {
    app.disableHardwareAcceleration();
    startupLog('hardware acceleration disabled');
} catch (error) {
    startupLog(`disableHardwareAcceleration failed: ${error.message}`);
}

let heartbeat = 0;
const heartbeatTimer = setInterval(() => {
    heartbeat += 1;
    startupLog(`alive ${heartbeat * 300}ms`);
    if (heartbeat >= 20) clearInterval(heartbeatTimer);
}, 300);
heartbeatTimer.unref?.();

function configPath() {
    return path.join(app.getPath('userData'), 'config.json');
}

function readConfig() {
    try {
        return JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    } catch {
        return {};
    }
}

function saveConfig(patch) {
    const next = Object.assign({}, readConfig(), patch || {});
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(next, null, 2), 'utf8');
    return next;
}

function createWindow() {
    startupLog('createWindow: start');
    mainWindow = new BrowserWindow({
        width: 1180,
        height: 820,
        minWidth: 940,
        minHeight: 620,
        backgroundColor: '#F6F6F7',
        title: 'ops-agent — Серверы',
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            /* sandbox выключен осознанно: на защищённых машинах рендерер падает с launch-failed (exitCode 18).
               Окно грузит только локальные файлы, внешних источников нет. */
            sandbox: false
        }
    });
    mainWindow.once('ready-to-show', () => {
        startupLog('createWindow: ready-to-show');
        mainWindow.show();
    });
    mainWindow.webContents.on('did-finish-load', () => startupLog('webContents: did-finish-load'));
    mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
        startupLog(`preload-error ${preloadPath}: ${error && error.message}`);
    });
    mainWindow.webContents.on('render-process-gone', (_event, details) => {
        startupLog(`render-process-gone: ${JSON.stringify(details)}`);
    });
    mainWindow.on('closed', () => {
        startupLog('window closed');
        mainWindow = null;
    });
    mainWindow.on('close', () => startupLog('window close requested'));
    mainWindow.on('unresponsive', () => startupLog('window unresponsive'));
    mainWindow.on('responsive', () => startupLog('window responsive'));
    if (mainWindow.webContents) {
        mainWindow.webContents.on('crashed', () => startupLog('webContents: crashed'));
    }
    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'))
        .then(() => startupLog('loadFile: ok'))
        .catch((error) => startupLog(`loadFile failed: ${error.message}`));
    startupLog('createWindow: done');
}

app.on('child-process-gone', (_event, details) => {
    startupLog(`child-process-gone: ${JSON.stringify(details)}`);
});
app.on('before-quit', () => startupLog('app: before-quit'));
app.on('will-quit', () => startupLog('app: will-quit'));
app.on('quit', () => startupLog('app: quit'));
process.on('exit', (code) => startupLog(`process exit code=${code}`));

app.whenReady().then(() => {
    startupLog('app: ready');
    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('app:init', () => ({
    schema: { fields: FIELDS, groups: GROUPS, roles: ROLES },
    config: readConfig()
}));

ipcMain.handle('inventory:read', (_event, filePath) => {
    try {
        const { text, hash, path: resolved } = readInventory(filePath);
        const doc = parse(text);
        return { ok: true, path: resolved, hash, doc };
    } catch (error) {
        return { ok: false, code: 'READ_FAILED', message: error.message };
    }
});

ipcMain.handle('inventory:validate', (_event, payload) => {
    const { server, all, originalName } = payload || {};
    return { ok: true, errors: validateServer(server, all, originalName) };
});

ipcMain.handle('inventory:write', (_event, payload) => {
    const { filePath, expectedHash, doc, changedNames, force } = payload || {};
    try {
        const names = Array.isArray(changedNames) ? changedNames : [];
        const errors = [];
        for (const name of names) {
            const server = (doc.servers || []).find((item) => item.name === name);
            if (!server) continue;
            errors.push(...validateServer(server, doc.servers, name));
        }
        if (errors.length > 0) {
            return { ok: false, code: 'VALIDATION', errors };
        }
        const text = serialize(doc);
        const result = writeInventory(filePath, text, expectedHash, { force: Boolean(force) });
        if (!result.ok) return result;
        return { ok: true, hash: result.hash, backupPath: result.backupPath };
    } catch (error) {
        return { ok: false, code: 'WRITE_FAILED', message: error.message };
    }
});

ipcMain.handle('dialog:pick', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Выберите servers/inventory.md',
        properties: ['openFile'],
        filters: [{ name: 'Markdown', extensions: ['md'] }]
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
});

ipcMain.handle('config:get', () => readConfig());
ipcMain.handle('config:set', (_event, patch) => saveConfig(patch));

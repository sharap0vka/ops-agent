'use strict';

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

const { readInventory, writeInventory } = require('./src/save');
const { parse, serialize } = require('./src/markdown');
const { FIELDS, GROUPS, ROLES } = require('./src/schema');
const { validateServer } = require('./src/validate');

let mainWindow = null;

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
    mainWindow = new BrowserWindow({
        width: 1180,
        height: 820,
        minWidth: 940,
        minHeight: 620,
        backgroundColor: '#F6F6F7',
        title: 'ops-agent — Серверы',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        }
    });
    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

app.whenReady().then(() => {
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

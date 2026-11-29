'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    init: () => ipcRenderer.invoke('app:init'),
    readInventory: (filePath) => ipcRenderer.invoke('inventory:read', filePath),
    validate: (payload) => ipcRenderer.invoke('inventory:validate', payload),
    writeInventory: (payload) => ipcRenderer.invoke('inventory:write', payload),
    pickFile: () => ipcRenderer.invoke('dialog:pick'),
    getConfig: () => ipcRenderer.invoke('config:get'),
    setConfig: (patch) => ipcRenderer.invoke('config:set', patch)
});

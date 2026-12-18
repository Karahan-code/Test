'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadDb: () => ipcRenderer.invoke('db:load'),
  saveDb: (db) => ipcRenderer.invoke('db:save', db),
  getDataPath: () => ipcRenderer.invoke('db:path'),
  openDataFolder: () => ipcRenderer.invoke('db:openFolder'),
  parsePdf: (payload) => ipcRenderer.invoke('pdf:parse', payload),
  aiEnrich: (payload) => ipcRenderer.invoke('ai:enrich', payload),
  aiTest: (ai) => ipcRenderer.invoke('ai:test', ai),
  setWindowTheme: (theme) => ipcRenderer.invoke('win:theme', theme),
  isElectron: true,
});

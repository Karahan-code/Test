'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  signalAppReady: () => ipcRenderer.invoke('app:ready'),
  loadDb: () => ipcRenderer.invoke('db:load'),
  saveDb: (db) => ipcRenderer.invoke('db:save', db),
  getDataPath: () => ipcRenderer.invoke('db:path'),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  openDataFolder: () => ipcRenderer.invoke('db:openFolder'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  saveTestPackFile: (payload) => ipcRenderer.invoke('pack:saveFile', payload),
  openTestPackFile: () => ipcRenderer.invoke('pack:openFile'),
  parsePdf: (payload) => ipcRenderer.invoke('pdf:parse', payload),
  cancelPdfJob: (jobId) => ipcRenderer.invoke('pdf:cancel', jobId),
  onPdfProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('pdf:progress', handler);
    return () => ipcRenderer.removeListener('pdf:progress', handler);
  },
  aiEnrich: (payload) => ipcRenderer.invoke('ai:enrich', payload),
  onAiProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('ai:progress', handler);
    return () => ipcRenderer.removeListener('ai:progress', handler);
  },
  aiTest: (ai) => ipcRenderer.invoke('ai:test', ai),
  aiListModels: (ai) => ipcRenderer.invoke('ai:listModels', ai),
  setWindowTheme: (theme) => ipcRenderer.invoke('win:theme', theme),
  isElectron: true,
});

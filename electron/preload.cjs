'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  signalAppReady: () => ipcRenderer.invoke('app:ready'),
  loadDb: () => ipcRenderer.invoke('db:load'),
  saveDb: (db) => ipcRenderer.invoke('db:save', db),
  getDataPath: () => ipcRenderer.invoke('db:path'),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  openDataFolder: () => ipcRenderer.invoke('db:openFolder'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  getFilePath: (file) => {
    try {
      return webUtils && file ? webUtils.getPathForFile(file) || '' : '';
    } catch {
      return '';
    }
  },
  checkFileExists: (filePath) => ipcRenderer.invoke('fs:exists', filePath),
  pickPdfFile: () => ipcRenderer.invoke('pdf:pickFile'),
  renderPdfPage: (payload) => ipcRenderer.invoke('pdf:renderPage', payload),
  rescanPdfQuestions: (payload) => ipcRenderer.invoke('pdf:rescanQuestions', payload),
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
  setWindowFullScreen: (flag) => ipcRenderer.invoke('win:setFullScreen', flag),
  getUpdateInfo: () => ipcRenderer.invoke('update:info'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('update:status', handler);
    return () => ipcRenderer.removeListener('update:status', handler);
  },
  onNavCommand: (cb) => {
    const handler = (_e, dir) => cb(dir);
    ipcRenderer.on('nav:command', handler);
    return () => ipcRenderer.removeListener('nav:command', handler);
  },
  onOpenedTestPack: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('pack:opened', handler);
    return () => ipcRenderer.removeListener('pack:opened', handler);
  },
  consumePendingTestPack: () => ipcRenderer.invoke('pack:consumePending'),
  writeClipboardPng: (dataUrl) => ipcRenderer.invoke('clipboard:writePng', dataUrl),
  savePngFile: (payload) => ipcRenderer.invoke('file:savePng', payload),
  listAutoBackups: () => ipcRenderer.invoke('backup:list'),
  createAutoBackup: () => ipcRenderer.invoke('backup:create'),
  readAutoBackup: (fileName) => ipcRenderer.invoke('backup:read', fileName),
  openBackupsFolder: () => ipcRenderer.invoke('backup:openFolder'),
  openPortalBrowser: (opts) => ipcRenderer.invoke('portal:open', opts),
  onPortalPdfCaptured: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('portal:pdfCaptured', handler);
    return () => ipcRenderer.removeListener('portal:pdfCaptured', handler);
  },
  readCapturedPdf: (filePath) => ipcRenderer.invoke('portal:readCapturedPdf', filePath),
  isElectron: true,
});

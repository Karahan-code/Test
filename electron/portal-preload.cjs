'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('portalApi', {
  navigate: (url) => ipcRenderer.invoke('portal-ui:navigate', url),
  back: () => ipcRenderer.invoke('portal-ui:back'),
  forward: () => ipcRenderer.invoke('portal-ui:forward'),
  reload: () => ipcRenderer.invoke('portal-ui:reload'),
  openExternal: () => ipcRenderer.invoke('portal-ui:openExternal'),
  capturePagePdf: (folderId) => ipcRenderer.invoke('portal-ui:capturePagePdf', { folderId }),
  importCaptured: (payload) => ipcRenderer.invoke('portal-ui:importCaptured', payload),
  dismissBanner: () => ipcRenderer.invoke('portal-ui:dismissBanner'),
  saveBookmarks: (bookmarks) => ipcRenderer.invoke('portal-ui:saveBookmarks', bookmarks),
  getInit: () => ipcRenderer.invoke('portal-ui:init'),
  onState: (cb) => {
    const h = (_e, data) => cb(data);
    ipcRenderer.on('portal-ui:state', h);
    return () => ipcRenderer.removeListener('portal-ui:state', h);
  },
  onCaptured: (cb) => {
    const h = (_e, data) => cb(data);
    ipcRenderer.on('portal-ui:captured', h);
    return () => ipcRenderer.removeListener('portal-ui:captured', h);
  },
});

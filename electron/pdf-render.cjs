'use strict';
// Offscreen PDF -> PNG page renderer using Electron's Chromium + pdfjs-dist (fallback for vision-only LLMs).
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { BrowserWindow } = require('electron');

function resolveUnpackedPdfjsRoot() {
  const pkgDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const unpacked = pkgDir.replace(/([\\/])app\.asar([\\/])/i, '$1app.asar.unpacked$2');
  return fs.existsSync(path.join(unpacked, 'legacy')) ? unpacked : pkgDir;
}

async function renderPdfPagesToPngs(buffer, { maxPages = 16, scale = 1.6 } = {}) {
  const root = resolveUnpackedPdfjsRoot();
  const toUrl = (rel, trailingSlash = false) => {
    const u = pathToFileURL(path.join(root, rel)).href;
    return trailingSlash && !u.endsWith('/') ? u + '/' : u;
  };

  const win = new BrowserWindow({
    show: false,
    width: 1024,
    height: 1400,
    webPreferences: {
      offscreen: true,
      contextIsolation: false,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  try {
    await win.loadFile(path.join(__dirname, 'pdf-render.html'));
    const payload = {
      base64: buffer.toString('base64'),
      pdfjsUrl: toUrl(path.join('legacy', 'build', 'pdf.min.mjs')),
      workerUrl: toUrl(path.join('legacy', 'build', 'pdf.worker.min.mjs')),
      cMapUrl: toUrl('cmaps', true),
      standardFontDataUrl: toUrl('standard_fonts', true),
      maxPages,
      scale,
    };
    return await win.webContents.executeJavaScript(`window.__renderPdfPages(${JSON.stringify(payload)})`, true);
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

module.exports = { renderPdfPagesToPngs };

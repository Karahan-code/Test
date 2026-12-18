'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, Menu, nativeImage, session, shell } = require('electron');
const store = require('./store.cjs');
const { parsePdfDocument } = require('./parser.cjs');
const { parsePdfMultimodalWithAI, enrichQuestions, callLLM } = require('./ai.cjs');
const { renderPdfPagesToPngs } = require('./pdf-render.cjs');

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const isDev = !!DEV_URL;
const OVERLAY = {
  dark: { color: '#131314', symbolColor: '#E8EAED', height: 40 },
  light: { color: '#F8F9FA', symbolColor: '#202124', height: 40 },
};

let win = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'build', 'icon.ico'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'build', 'icon.png'),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function createWindow() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Test',
    backgroundColor: '#131314',
    icon: resolveAppIcon(),
    titleBarStyle: 'hidden',
    titleBarOverlay: OVERLAY.dark,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Dropping a file onto the window must never navigate away from the app
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !(DEV_URL && url.startsWith(DEV_URL))) e.preventDefault();
  });

  if (isDev) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  if (!isDev) {
    session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
      cb({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'",
          ],
        },
      });
    });
  }
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ---------------------------------------------------------------- IPC
ipcMain.handle('db:load', () => store.load());
ipcMain.handle('db:save', (_e, db) => store.save(db));
ipcMain.handle('db:path', () => store.filePath());
ipcMain.handle('db:openFolder', async () => {
  const p = store.filePath();
  if (fs.existsSync(p)) shell.showItemInFolder(p);
  else await shell.openPath(path.dirname(p));
});

ipcMain.handle('win:theme', (_e, theme) => {
  if (!win || win.isDestroyed()) return;
  const o = OVERLAY[theme] || OVERLAY.dark;
  win.setBackgroundColor(o.color);
  if (typeof win.setTitleBarOverlay === 'function') {
    try {
      win.setTitleBarOverlay(o);
    } catch {
      /* not supported on this platform */
    }
  }
});

ipcMain.handle('pdf:parse', async (_e, { data, fileName, mode, ai }) => {
  try {
    const buffer = Buffer.from(data);
    const fallbackTitle = String(fileName || 'Test').replace(/\.pdf$/i, '');

    // Smart AI mode: send the original PDF directly (multimodal), never locally extracted raw text.
    if (mode === 'ai' && ai?.apiKey) {
      try {
        const res = await parsePdfMultimodalWithAI(ai, buffer, fileName, renderPdfPagesToPngs);
        if (res.booklets.length && res.questions.length) {
          return {
            ok: true,
            mode: 'ai',
            title: res.title || fallbackTitle,
            booklets: res.booklets,
            questions: res.questions,
            warnings: res.warnings,
            hasKey: res.hasKey,
          };
        }
        // If AI returned no questions, fall back to offline coordinate-aware parser
        const local = await parsePdfDocument(buffer, fileName);
        if (local.empty) return { ok: false, error: 'empty_pdf' };
        return { ok: true, mode: 'local', ...local, aiError: 'AI returned no questions' };
      } catch (err) {
        const local = await parsePdfDocument(buffer, fileName);
        if (local.empty) {
          return { ok: false, error: 'parse_failed', detail: String(err.message || err) };
        }
        return { ok: true, mode: 'local', ...local, aiError: String(err.message || err) };
      }
    }

    // Local (Offline) mode: coordinate-aware pdfjs-dist extraction + two-column + horizontal key table + multi-booklet
    const local = await parsePdfDocument(buffer, fileName);
    if (local.empty) {
      return { ok: false, error: 'empty_pdf' };
    }
    return { ok: true, mode: 'local', ...local };
  } catch (err) {
    return { ok: false, error: 'parse_failed', detail: String(err.message || err) };
  }
});

ipcMain.handle('ai:enrich', async (_e, { ai, questions }) => {
  try {
    const items = await enrichQuestions(ai, questions);
    return { ok: true, items };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('ai:test', async (_e, ai) => {
  try {
    await callLLM(ai, 'Reply with the JSON object {"ok": true}.', 'ping');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

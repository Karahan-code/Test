'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, Menu, nativeImage, session, shell } = require('electron');
const store = require('./store.cjs');
const { parsePdfDocument, parsePdfBuffer } = require('./parser.cjs');
const { parsePdfWithAI, enrichQuestions, listProviderModels, testProviderConnection } = require('./ai.cjs');
const { renderPdfPagesToPngs } = require('./pdf-render.cjs');

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const isDev = !!DEV_URL;
const OVERLAY = {
  dark: { color: '#131314', symbolColor: '#E8EAED', height: 40 },
  light: { color: '#F8F9FA', symbolColor: '#202124', height: 40 },
};

let win = null;
const activeJobs = new Map();

// Keep development data & API keys isolated from packaged Setup / Portable userData (%APPDATA%/Test)
if (!app.isPackaged) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Test-Dev'));
}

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

/**
 * Loads the persisted decrypted API key & model for the active provider so pdf:parse,
 * ai:enrich, ai:listModels, and ai:test ALWAYS read from the exact same source of truth.
 */
async function resolveAiConfig(overrideAi) {
  const db = await store.load();
  const s = db.settings || {};
  const provider = (overrideAi?.provider || s.aiProvider || 'gemini').trim();
  const storedKey = (s.apiKeys?.[provider] || '').trim();
  const storedModel = (s.aiModels?.[provider] || '').trim();
  const storedBase = (s.ollamaBaseUrl || 'http://localhost:11434').trim();

  return {
    provider,
    apiKey: (overrideAi?.apiKey || '').trim() || storedKey,
    model: (overrideAi?.model || '').trim() || storedModel,
    baseUrl: (overrideAi?.baseUrl || '').trim() || storedBase,
  };
}

function sendEvent(channel, payload) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

// ---------------------------------------------------------------- IPC
ipcMain.handle('db:load', () => store.load());
ipcMain.handle('db:save', (_e, db) => store.save(db));
ipcMain.handle('db:path', () => store.filePath());
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('db:openFolder', async () => {
  const p = store.filePath();
  if (fs.existsSync(p)) shell.showItemInFolder(p);
  else await shell.openPath(path.dirname(p));
});
ipcMain.handle('shell:openExternal', async (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    await shell.openExternal(url);
  }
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

ipcMain.handle('pdf:cancel', (_e, jobId) => {
  const ctrl = activeJobs.get(jobId);
  if (ctrl) {
    ctrl.abort(new Error('Cancelled'));
    activeJobs.delete(jobId);
    return { ok: true };
  }
  return { ok: false };
});

ipcMain.handle('pdf:parse', async (_e, { data, fileName, mode, ai, jobId, includeEnrich }) => {
  const ctrl = new AbortController();
  if (jobId) activeJobs.set(jobId, ctrl);

  const emitProgress = (info) => {
    if (jobId) sendEvent('pdf:progress', { jobId, ...info });
  };

  try {
    const buffer = Buffer.from(data);
    const fallbackTitle = String(fileName || 'Test').replace(/\.pdf$/i, '');
    const resolvedAi = await resolveAiConfig(ai);
    const aiReady = resolvedAi.provider === 'ollama' ? !!resolvedAi.baseUrl : !!resolvedAi.apiKey;

    let cachedLocal = null;
    const getLocal = async () => {
      if (!cachedLocal) {
        cachedLocal = await parsePdfDocument(buffer, fileName, {
          signal: ctrl.signal,
          onProgress: emitProgress,
        });
      }
      return cachedLocal;
    };

    if (mode === 'ai' && aiReady) {
      try {
        emitProgress({ stage: 'ai_extract', current: 0, total: 1 });
        const res = await parsePdfWithAI(resolvedAi, {
          buffer,
          fileName,
          signal: ctrl.signal,
          onProgress: emitProgress,
          includeEnrich: !!includeEnrich,
          renderPagesToPng: renderPdfPagesToPngs,
          extractLocal: async () => {
            const localResult = await getLocal();
            const cleanText = await parsePdfBuffer(buffer, { signal: ctrl.signal });
            return { localResult, cleanText };
          },
        });
        if (ctrl.signal.aborted) return { ok: false, cancelled: true };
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
        const local = await getLocal();
        if (local.empty) return { ok: false, error: 'empty_pdf' };
        return { ok: true, mode: 'local', ...local, aiError: 'AI returned 0 valid questions' };
      } catch (err) {
        if (ctrl.signal.aborted || /cancelled/i.test(String(err.message || ''))) {
          return { ok: false, cancelled: true };
        }
        console.error('[pdf:parse] Smart AI error, falling back to MuPDF local parser:', err);
        const local = await getLocal();
        if (local.empty) {
          return { ok: false, error: 'parse_failed', detail: String(err.message || err) };
        }
        return { ok: true, mode: 'local', ...local, aiError: String(err.message || err) };
      }
    }

    // Local (Offline) mode powered by MuPDF WASM
    emitProgress({ stage: 'reading', current: 0, total: 1 });
    const local = await getLocal();
    if (ctrl.signal.aborted) return { ok: false, cancelled: true };
    if (local.empty) {
      return { ok: false, error: 'empty_pdf' };
    }
    return { ok: true, mode: 'local', ...local };
  } catch (err) {
    if (ctrl.signal.aborted || /cancelled/i.test(String(err.message || ''))) {
      return { ok: false, cancelled: true };
    }
    console.error('[pdf:parse] Fatal error:', err);
    return { ok: false, error: 'parse_failed', detail: String(err.message || err) };
  } finally {
    if (jobId) activeJobs.delete(jobId);
  }
});

ipcMain.handle('ai:enrich', async (_e, { ai, questions, jobId }) => {
  const ctrl = new AbortController();
  if (jobId) activeJobs.set(jobId, ctrl);
  try {
    const resolvedAi = await resolveAiConfig(ai);
    const items = await enrichQuestions(resolvedAi, questions, {
      signal: ctrl.signal,
      onProgress: (info) => sendEvent('ai:progress', { jobId, ...info }),
    });
    return { ok: true, items };
  } catch (err) {
    if (ctrl.signal.aborted || /cancelled/i.test(String(err.message || ''))) {
      return { ok: false, cancelled: true, error: 'Cancelled' };
    }
    console.error('[ai:enrich] Error:', err);
    return { ok: false, error: String(err.message || err) };
  } finally {
    if (jobId) activeJobs.delete(jobId);
  }
});

ipcMain.handle('ai:listModels', async (_e, ai) => {
  try {
    const resolvedAi = await resolveAiConfig(ai);
    const models = await listProviderModels(resolvedAi);
    return { ok: true, models };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('ai:test', async (_e, ai) => {
  try {
    const resolvedAi = await resolveAiConfig(ai);
    return await testProviderConnection(resolvedAi);
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

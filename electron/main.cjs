'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, session, shell } = require('electron');
const store = require('./store.cjs');
const {
  parsePdfDocument,
  parsePdfBuffer,
  verifyAndRepairQuestions,
  renderPdfPagePng,
  rescanSpecificQuestions,
} = require('./parser.cjs');
const {
  parsePdfWithAI,
  enrichQuestions,
  repairBrokenQuestionsWithAI,
  listProviderModels,
  testProviderConnection,
} = require('./ai.cjs');
const { renderPdfPagesToPngs } = require('./pdf-render.cjs');
const { createUpdater } = require('./updater.cjs');
const { createPortalBrowserController } = require('./portal-browser.cjs');

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const isDev = !!DEV_URL;
const OVERLAY = {
  dark: { color: '#131314', symbolColor: '#E8EAED', height: 40 },
  light: { color: '#F8F9FA', symbolColor: '#202124', height: 40 },
};

let win = null;
let splashWin = null;
let updater = null;
let portalBrowser = null;
let pendingTestPackPath = null;
let revealDone = false;
let rendererReady = false;
let minTimerDone = false;
const activeJobs = new Map();

function extractTestPackArg(argv) {
  for (const arg of argv || []) {
    if (typeof arg === 'string' && /\.testpack$/i.test(arg) && fs.existsSync(arg)) {
      return arg;
    }
  }
  return null;
}

async function deliverTestPackFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return;
  try {
    const content = await fs.promises.readFile(filePath, 'utf8');
    const payload = { fileName: path.basename(filePath), content };
    if (win && !win.isDestroyed() && rendererReady) {
      sendEvent('pack:opened', payload);
    } else {
      pendingTestPackPath = filePath;
    }
  } catch (err) {
    console.warn('[testpack] Failed to read associated file:', err.message || err);
  }
}

// Keep development data & API keys isolated from packaged Setup / Portable userData (%APPDATA%/Test)
if (!app.isPackaged) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Test-Dev'));
}

// Capture cold-start .testpack CLI argument
const initialPackArg = extractTestPackArg(process.argv.slice(1));
if (initialPackArg) pendingTestPackPath = initialPackArg;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
    const packArg = extractTestPackArg(commandLine);
    if (packArg) deliverTestPackFile(packArg);
  });
}

// macOS open-file association handler
app.on('open-file', (event, filePath) => {
  if (/\.testpack$/i.test(filePath || '')) {
    event.preventDefault();
    deliverTestPackFile(filePath);
  }
});

function resolveIconFilePath(preferPng = false) {
  const names = preferPng ? ['icon.png', 'icon.ico'] : ['icon.ico', 'icon.png'];
  const bases = [
    path.join(__dirname, '..', 'build'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'build'),
  ];
  for (const base of bases) {
    for (const n of names) {
      const p = path.join(base, n);
      if (p && fs.existsSync(p)) return p;
    }
  }
  return null;
}

function resolveAppIcon() {
  const p = resolveIconFilePath(false);
  if (!p) return undefined;
  const img = nativeImage.createFromPath(p);
  return img.isEmpty() ? undefined : img;
}

function tryRevealMainWindow() {
  if (revealDone || !rendererReady || !minTimerDone || !win || win.isDestroyed()) return;
  revealDone = true;

  try {
    win.setOpacity(0);
  } catch {
    /* platform opacity optional */
  }
  win.show();
  win.focus();

  let step = 0;
  const steps = 8;
  const timer = setInterval(() => {
    step++;
    const t = Math.min(1, step / steps);
    if (win && !win.isDestroyed()) {
      try {
        win.setOpacity(t);
      } catch {
        /* ignore */
      }
    }
    if (splashWin && !splashWin.isDestroyed()) {
      try {
        splashWin.setOpacity(Math.max(0, 1 - t));
      } catch {
        /* ignore */
      }
    }
    if (step >= steps) {
      clearInterval(timer);
      if (splashWin && !splashWin.isDestroyed()) {
        splashWin.close();
        splashWin = null;
      }
    }
  }, 24);
}

function createWindow() {
  Menu.setApplicationMenu(null);
  const prefs = store.readInitialPrefsSync();
  const isLight = prefs.theme === 'light';
  const bgHex = isLight ? '#F8F9FA' : '#131314';
  const overlay = isLight ? OVERLAY.light : OVERLAY.dark;
  const icon = resolveAppIcon();

  revealDone = false;
  rendererReady = false;
  minTimerDone = false;

  // Instant frameless branded splash screen matching saved Dark/Light HEX palette
  splashWin = new BrowserWindow({
    width: 380,
    height: 290,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    center: true,
    show: false,
    backgroundColor: bgHex,
    icon,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const pngPath = resolveIconFilePath(true);
  const iconUrl = pngPath ? pathToFileURL(pngPath).href : '';
  splashWin.loadFile(path.join(__dirname, 'splash.html'), {
    query: {
      theme: prefs.theme,
      lang: prefs.lang,
      version: app.getVersion() || '1.8.0',
      icon: iconUrl,
    },
  });
  splashWin.once('ready-to-show', () => {
    if (splashWin && !splashWin.isDestroyed() && !revealDone) splashWin.show();
  });

  // Minimum splash visibility (750ms) before smooth transition into main window
  setTimeout(() => {
    minTimerDone = true;
    tryRevealMainWindow();
  }, 750);

  // Failsafe so the main window is guaranteed to show even if app:ready is delayed
  setTimeout(() => {
    rendererReady = true;
    minTimerDone = true;
    tryRevealMainWindow();
  }, 4000);

  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Test',
    backgroundColor: bgHex,
    icon,
    titleBarStyle: 'hidden',
    titleBarOverlay: overlay,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => {
    if (rendererReady) tryRevealMainWindow();
  });
  // Forward Windows mouse Back/Forward side buttons to the renderer navigation history
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward') sendEvent('nav:command', 'back');
    else if (cmd === 'browser-forward') sendEvent('nav:command', 'forward');
  });
  win.on('closed', () => {
    win = null;
    if (splashWin && !splashWin.isDestroyed()) {
      splashWin.close();
      splashWin = null;
    }
  });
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

function sendEvent(channel, payload) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

app.whenReady().then(() => {
  if (!isDev) {
    session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
      cb({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' file: data: blob:; connect-src 'none'; object-src 'none'",
          ],
        },
      });
    });
  }

  updater = createUpdater({
    sendStatus: (status) => sendEvent('update:status', status),
  });

  portalBrowser = createPortalBrowserController({
    store,
    getIcon: resolveAppIcon,
    onImportPdf: (payload) => {
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore();
        win.focus();
      }
      sendEvent('portal:pdfCaptured', { ...payload, autoImport: true });
    },
    onNotifyCaptured: (payload) => {
      sendEvent('portal:pdfCaptured', { ...payload, autoImport: false });
    },
  });

  createWindow();

  // Rotating startup auto-backup (>6h old or modified data, max 5 snapshots, zero API keys)
  setTimeout(() => {
    store.maybeRunStartupAutoBackup().catch(() => {});
  }, 4000);

  // Silent startup update check ~3s after launch (when packaged & autoCheckUpdates !== false)
  if (app.isPackaged) {
    const prefs = store.readInitialPrefsSync();
    if (prefs.autoCheckUpdates !== false) {
      setTimeout(() => {
        updater?.checkForUpdates({ silent: true }).catch(() => {});
      }, 3200);
    }
  }

  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/**
 * Loads the persisted decrypted API key & model for the active provider so pdf:parse,
 * pdf:rescanQuestions, ai:enrich, ai:listModels, and ai:test ALWAYS read from the exact same source of truth.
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

// ---------------------------------------------------------------- IPC
ipcMain.handle('app:ready', () => {
  rendererReady = true;
  tryRevealMainWindow();
  return { ok: true };
});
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

// Auto-update IPC (checks GitHub Releases API; redirects users to https://karahan-code.github.io/Test/)
ipcMain.handle('update:info', () => updater?.getInfo() || { isPortable: false, isPackaged: app.isPackaged, currentVersion: app.getVersion(), websiteUrl: 'https://karahan-code.github.io/Test/' });
ipcMain.handle('update:check', () => updater?.checkForUpdates({ silent: false }) || { ok: false });
ipcMain.handle('update:download', () => updater?.downloadUpdate() || { ok: false });
ipcMain.handle('update:install', () => updater?.installUpdate() || { ok: false });

// Consume any cold-start .testpack file opened via OS double-click
ipcMain.handle('pack:consumePending', async () => {
  if (!pendingTestPackPath || !fs.existsSync(pendingTestPackPath)) return null;
  const p = pendingTestPackPath;
  pendingTestPackPath = null;
  try {
    const content = await fs.promises.readFile(p, 'utf8');
    return { fileName: path.basename(p), content };
  } catch {
    return null;
  }
});

// Shareable Result Card PNG clipboard & file export
ipcMain.handle('clipboard:writePng', (_e, dataUrl) => {
  try {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return { ok: false, error: 'Invalid PNG data URL' };
    }
    const img = nativeImage.createFromDataURL(dataUrl);
    if (img.isEmpty()) return { ok: false, error: 'Empty image' };
    clipboard.writeImage(img);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('file:savePng', async (_e, { defaultName, dataUrl }) => {
  try {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return { ok: false, error: 'Invalid image data' };
    }
    const res = await dialog.showSaveDialog(win || undefined, {
      defaultPath: defaultName || 'Test-Result.png',
      filters: [{ name: 'PNG Image (*.png)', extensions: ['png'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    const b64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
    await fs.promises.writeFile(res.filePath, Buffer.from(b64, 'base64'));
    return { ok: true, filePath: res.filePath };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// Rotating Auto-Backups (userData/backups/, max 5 snapshots, zero API keys)
ipcMain.handle('backup:list', () => store.listAutoBackups());
ipcMain.handle('backup:create', () => store.createAutoBackup());
ipcMain.handle('backup:read', (_e, fileName) => store.readAutoBackup(fileName));
ipcMain.handle('backup:openFolder', async () => {
  const dir = store.backupsDir();
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
});

// Isolated In-App Portal Browser ("Tarayıcıdan Al / From Browser")
ipcMain.handle('portal:open', (_e, opts) => portalBrowser?.open(opts || {}) || { ok: false });
ipcMain.handle('portal:readCapturedPdf', async (_e, filePath) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: 'File not found' };
    const buf = await fs.promises.readFile(filePath);
    return { ok: true, fileName: path.basename(filePath), filePath, data: new Uint8Array(buf) };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// Focus / Fullscreen toggle
ipcMain.handle('win:setFullScreen', (_e, flag) => {
  if (!win || win.isDestroyed()) return { ok: false, isFullScreen: false };
  try {
    win.setFullScreen(Boolean(flag));
    return { ok: true, isFullScreen: win.isFullScreen() };
  } catch {
    return { ok: false, isFullScreen: false };
  }
});

// Source PDF picker & existence check for Re-scan / PDF Page Preview
ipcMain.handle('fs:exists', (_e, filePath) => {
  if (typeof filePath !== 'string' || !filePath.trim()) return false;
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
});

ipcMain.handle('pdf:pickFile', async () => {
  try {
    const res = await dialog.showOpenDialog(win || undefined, {
      properties: ['openFile'],
      filters: [{ name: 'PDF (*.pdf)', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePaths?.length) return { ok: false, cancelled: true };
    const filePath = res.filePaths[0];
    return { ok: true, filePath, fileName: path.basename(filePath) };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// Render a single PDF page via MuPDF for Source PDF Page Preview & Region Crop
ipcMain.handle('pdf:renderPage', async (_e, { filePath, data, pageIndex = 0, scale = 2.0 }) => {
  try {
    let buffer = null;
    if (data) {
      buffer = Buffer.from(data);
    } else if (typeof filePath === 'string' && filePath.trim() && fs.existsSync(filePath)) {
      buffer = await fs.promises.readFile(filePath);
    } else {
      return { ok: false, error: 'file_not_found' };
    }
    return await renderPdfPagePng(buffer, pageIndex, { scale });
  } catch (err) {
    console.error('[pdf:renderPage] Error:', err);
    return { ok: false, error: String(err.message || err) };
  }
});

// Re-scan & repair ONLY selected/broken question numbers from a source PDF
ipcMain.handle(
  'pdf:rescanQuestions',
  async (_e, { filePath, data, questionNumbers, bookletIndex = 0, bookletLabel = '', useAi = false, ai }) => {
    try {
      let buffer = null;
      if (data) {
        buffer = Buffer.from(data);
      } else if (typeof filePath === 'string' && filePath.trim() && fs.existsSync(filePath)) {
        buffer = await fs.promises.readFile(filePath);
      } else {
        return { ok: false, error: 'file_not_found' };
      }

      const resolvedAi = await resolveAiConfig(ai);
      const aiReady = resolvedAi.provider === 'ollama' ? !!resolvedAi.baseUrl : !!resolvedAi.apiKey;
      const aiRepairFn =
        useAi && aiReady
          ? async ({ broken, rawPages, signal }) =>
              repairBrokenQuestionsWithAI(resolvedAi, {
                buffer,
                broken,
                rawPages,
                renderPagesToPng: renderPdfPagesToPngs,
                signal,
              })
          : null;

      return await rescanSpecificQuestions(buffer, {
        questionNumbers,
        bookletIndex,
        bookletLabel,
        aiRepairFn,
      });
    } catch (err) {
      console.error('[pdf:rescanQuestions] Error:', err);
      return { ok: false, error: String(err.message || err) };
    }
  }
);

// .testpack native Save & Open dialogs
ipcMain.handle('pack:saveFile', async (_e, { defaultName, content }) => {
  try {
    const res = await dialog.showSaveDialog(win || undefined, {
      defaultPath: defaultName || 'backup.testpack',
      filters: [
        { name: 'Test Pack (*.testpack)', extensions: ['testpack'] },
        { name: 'JSON (*.json)', extensions: ['json'] },
      ],
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    await fs.promises.writeFile(res.filePath, String(content || ''), 'utf8');
    return { ok: true, filePath: res.filePath };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('pack:openFile', async () => {
  try {
    const res = await dialog.showOpenDialog(win || undefined, {
      properties: ['openFile'],
      filters: [
        { name: 'Test Pack (*.testpack, *.json)', extensions: ['testpack', 'json'] },
      ],
    });
    if (res.canceled || !res.filePaths?.length) return { ok: false, cancelled: true };
    const filePath = res.filePaths[0];
    const content = await fs.promises.readFile(filePath, 'utf8');
    return { ok: true, fileName: path.basename(filePath), content };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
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

    const makeTargetedAiRepairFn = () =>
      aiReady && mode === 'ai'
        ? async ({ broken, rawPages, signal }) =>
            repairBrokenQuestionsWithAI(resolvedAi, {
              buffer,
              broken,
              rawPages,
              renderPagesToPng: renderPdfPagesToPngs,
              signal,
            })
        : null;

    let cachedLocal = null;
    const getLocal = async (allowAiRepair = false) => {
      if (!cachedLocal) {
        cachedLocal = await parsePdfDocument(buffer, fileName, {
          signal: ctrl.signal,
          onProgress: emitProgress,
          aiRepairFn: allowAiRepair ? makeTargetedAiRepairFn() : null,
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
            const localResult = await getLocal(false);
            const cleanText = await parsePdfBuffer(buffer, { signal: ctrl.signal });
            return { localResult, cleanText };
          },
        });
        if (ctrl.signal.aborted) return { ok: false, cancelled: true };
        if (res.booklets.length && res.questions.length) {
          // Run mandatory post-extraction verification pass on AI output too
          await verifyAndRepairQuestions(res, {
            signal: ctrl.signal,
            onProgress: emitProgress,
            aiRepairFn: makeTargetedAiRepairFn(),
          });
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
        const local = await getLocal(true);
        if (local.empty) return { ok: false, error: 'empty_pdf' };
        return { ok: true, mode: 'local', ...local, aiError: 'AI returned 0 valid questions' };
      } catch (err) {
        if (ctrl.signal.aborted || /cancelled/i.test(String(err.message || ''))) {
          return { ok: false, cancelled: true };
        }
        console.error('[pdf:parse] Smart AI error, falling back to MuPDF local parser:', err);
        const local = await getLocal(false);
        if (local.empty) {
          return { ok: false, error: 'parse_failed', detail: String(err.message || err) };
        }
        return { ok: true, mode: 'local', ...local, aiError: String(err.message || err) };
      }
    }

    // Local (Offline) mode powered by MuPDF WASM + mandatory Pass 1 verification & repair
    emitProgress({ stage: 'reading', current: 0, total: 1 });
    const local = await getLocal(false);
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

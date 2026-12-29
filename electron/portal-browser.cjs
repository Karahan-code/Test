'use strict';
/**
 * Isolated In-App Portal Browser ("Tarayıcıdan Al / From Browser"):
 *  - Isolated session partition (`persist:portal-browser`), contextIsolation: true, nodeIntegration: false, sandbox: true.
 *  - Never scrapes sites or reads credentials; logins live purely inside Electron's local partition.
 *  - Intercepts `will-download` for PDFs -> saves into `userData/captured-pdfs/` and offers 1-click import into Test.
 *  - Supports "Capture Page as PDF" via `webContents.printToPDF({ printBackground: true })`.
 */
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, session, shell, WebContentsView } = require('electron');

const PARTITION = 'persist:portal-browser';
const TOOLBAR_H = 80;
const BANNER_H = 46;

function safePdfName(raw) {
  const base = String(raw || 'captured.pdf')
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}

function capturedDir() {
  const d = path.join(app.getPath('userData'), 'captured-pdfs');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function trFold(s) {
  return String(s || '')
    .normalize('NFC')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

function suggestFolderIdForFile(fileName, folders, activeFolderId) {
  const clean = trFold(fileName);
  const byParent = new Map();
  for (const f of folders || []) {
    const pid = f.parentId || 'root';
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(f);
  }
  const roots = byParent.get('root') || [];
  let matchedRoot = null;
  let bestScore = 0;
  for (const rf of roots) {
    const tokens = trFold(rf.name)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    if (!tokens.length) continue;
    let hits = 0;
    for (const tk of tokens) {
      if (clean.includes(tk)) hits++;
    }
    const sc = hits / tokens.length;
    if (hits > 0 && sc > bestScore) {
      bestScore = sc;
      matchedRoot = rf;
    }
  }
  if (!matchedRoot) return activeFolderId || '';

  const kids = byParent.get(matchedRoot.id) || [];
  const wantsVize = /\b(vize|ara)\b/.test(clean);
  const wantsFinal = /\b(final|donem\s*sonu)\b/.test(clean);
  const wantsYaz = /\b(yaz|yaz\s*okulu)\b/.test(clean);
  for (const k of kids) {
    const kn = trFold(k.name);
    if (wantsVize && /(vize|ara)/.test(kn)) return k.id;
    if (wantsFinal && /(final|donem\s*sonu)/.test(kn)) return k.id;
    if (wantsYaz && /yaz/.test(kn)) return k.id;
  }
  return matchedRoot.id;
}

function createPortalBrowserController({ store, getIcon, onImportPdf, onNotifyCaptured }) {
  let portalWin = null;
  let contentView = null;
  let bannerOpen = false;
  let activeFolderId = '';
  let cachedFolders = [];
  let cachedTheme = 'dark';
  let cachedLang = 'tr';
  let cachedBookmarks = [];
  let downloadHooked = false;

  const layout = () => {
    if (!portalWin || portalWin.isDestroyed() || !contentView) return;
    const [w, h] = portalWin.getContentSize();
    const topOffset = TOOLBAR_H + (bannerOpen ? BANNER_H : 0);
    contentView.setBounds({ x: 0, y: topOffset, width: w, height: Math.max(100, h - topOffset) });
  };

  const pushUiState = () => {
    if (!portalWin || portalWin.isDestroyed() || !contentView) return;
    const wc = contentView.webContents;
    portalWin.webContents.send('portal-ui:state', {
      theme: cachedTheme,
      lang: cachedLang,
      bookmarks: cachedBookmarks,
      folders: cachedFolders,
      activeFolderId,
      url: wc.getURL() || '',
      title: wc.getTitle() || '',
      canGoBack: wc.navigationHistory?.canGoBack?.() ?? wc.canGoBack(),
      canGoForward: wc.navigationHistory?.canGoForward?.() ?? wc.canGoForward(),
    });
  };

  const refreshMeta = async (opts = {}) => {
    const db = await store.load();
    cachedTheme = db.settings?.theme === 'light' ? 'light' : 'dark';
    cachedLang = db.settings?.lang === 'tr' ? 'tr' : 'en';
    cachedBookmarks = db.settings?.portalBookmarks || store.DEFAULT_PORTAL_BOOKMARKS();
    const byId = new Map((db.folders || []).map((f) => [f.id, f]));
    cachedFolders = (db.folders || []).map((f) => {
      const chain = [];
      let cur = f;
      const seen = new Set();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        chain.unshift(cur.name);
        cur = cur.parentId ? byId.get(cur.parentId) : null;
      }
      return { id: f.id, name: f.name, parentId: f.parentId || null, path: chain.join(' › ') };
    });
    if (opts.activeFolderId !== undefined) activeFolderId = opts.activeFolderId || '';
  };

  const hookDownloads = () => {
    if (downloadHooked) return;
    downloadHooked = true;
    const ses = session.fromPartition(PARTITION);
    ses.on('will-download', (_event, item) => {
      const rawName = item.getFilename() || 'document.pdf';
      const mime = String(item.getMimeType() || '').toLowerCase();
      const isPdf = /\.pdf$/i.test(rawName) || mime.includes('pdf');
      if (!isPdf) return;

      const fileName = safePdfName(rawName);
      const savePath = path.join(capturedDir(), `${Date.now()}-${fileName}`);
      item.setSavePath(savePath);

      item.once('done', async (_ev, state) => {
        if (state !== 'completed') return;
        await refreshMeta();
        const suggestedFolderId = suggestFolderIdForFile(fileName, cachedFolders, activeFolderId);
        bannerOpen = true;
        layout();
        if (portalWin && !portalWin.isDestroyed()) {
          portalWin.webContents.send('portal-ui:captured', {
            filePath: savePath,
            fileName,
            suggestedFolderId,
            folders: cachedFolders,
          });
        }
        onNotifyCaptured?.({ filePath: savePath, fileName, suggestedFolderId });
      });
    });
  };

  // Register toolbar IPC once
  ipcMain.handle('portal-ui:init', async () => {
    await refreshMeta();
    return {
      theme: cachedTheme,
      lang: cachedLang,
      bookmarks: cachedBookmarks,
      folders: cachedFolders,
      activeFolderId,
      url: contentView?.webContents?.getURL?.() || '',
      title: contentView?.webContents?.getTitle?.() || '',
      canGoBack: contentView?.webContents?.navigationHistory?.canGoBack?.() ?? false,
      canGoForward: contentView?.webContents?.navigationHistory?.canGoForward?.() ?? false,
    };
  });

  ipcMain.handle('portal-ui:navigate', (_e, rawUrl) => {
    if (!contentView) return { ok: false };
    let u = String(rawUrl || '').trim();
    if (!u) return { ok: false };
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    contentView.webContents.loadURL(u).catch(() => {});
    return { ok: true };
  });

  ipcMain.handle('portal-ui:back', () => {
    if (contentView?.webContents?.navigationHistory?.canGoBack?.()) {
      contentView.webContents.navigationHistory.goBack();
    }
  });

  ipcMain.handle('portal-ui:forward', () => {
    if (contentView?.webContents?.navigationHistory?.canGoForward?.()) {
      contentView.webContents.navigationHistory.goForward();
    }
  });

  ipcMain.handle('portal-ui:reload', () => {
    contentView?.webContents?.reload();
  });

  ipcMain.handle('portal-ui:openExternal', () => {
    const u = contentView?.webContents?.getURL?.();
    if (u && /^https?:\/\//i.test(u)) shell.openExternal(u);
  });

  ipcMain.handle('portal-ui:dismissBanner', () => {
    bannerOpen = false;
    layout();
  });

  ipcMain.handle('portal-ui:saveBookmarks', async (_e, nextBms) => {
    if (!Array.isArray(nextBms)) return { ok: false };
    const clean = nextBms
      .filter((b) => b && typeof b.url === 'string' && /^https?:\/\//i.test(b.url))
      .map((b) => ({ title: String(b.title || b.url).trim().slice(0, 40), url: b.url.trim() }));
    cachedBookmarks = clean;
    const db = await store.load();
    db.settings.portalBookmarks = clean;
    await store.save(db);
    return { ok: true };
  });

  ipcMain.handle('portal-ui:importCaptured', (_e, { filePath, fileName, folderId }) => {
    if (!filePath || !fs.existsSync(filePath)) return { ok: false };
    onImportPdf?.({ filePath, fileName: fileName || path.basename(filePath), folderId: folderId || null });
    return { ok: true };
  });

  ipcMain.handle('portal-ui:capturePagePdf', async (_e, { folderId }) => {
    if (!contentView) return { ok: false };
    try {
      const pdfBuf = await contentView.webContents.printToPDF({
        printBackground: true,
        margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
      });
      const rawTitle = contentView.webContents.getTitle() || 'web-page';
      const fileName = safePdfName(rawTitle.slice(0, 60));
      const savePath = path.join(capturedDir(), `${Date.now()}-${fileName}`);
      await fs.promises.writeFile(savePath, pdfBuf);
      await refreshMeta();
      const targetFolder = folderId || suggestFolderIdForFile(fileName, cachedFolders, activeFolderId) || null;
      onImportPdf?.({ filePath: savePath, fileName, folderId: targetFolder });
      return { ok: true, filePath: savePath, fileName };
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
  });

  async function open({ url, activeFolderId: folderId } = {}) {
    await refreshMeta({ activeFolderId: folderId || '' });
    hookDownloads();

    const startUrl = url || cachedBookmarks[0]?.url || 'https://ekampus.anadolu.edu.tr';

    if (portalWin && !portalWin.isDestroyed()) {
      if (portalWin.isMinimized()) portalWin.restore();
      portalWin.focus();
      pushUiState();
      if (url && contentView) contentView.webContents.loadURL(url).catch(() => {});
      return { ok: true };
    }

    bannerOpen = false;
    portalWin = new BrowserWindow({
      width: 1180,
      height: 780,
      minWidth: 780,
      minHeight: 540,
      title: cachedLang === 'tr' ? 'Test · Tarayıcıdan Al' : 'Test · From Browser',
      backgroundColor: cachedTheme === 'light' ? '#F8F9FA' : '#131314',
      icon: getIcon?.(),
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'portal-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    contentView = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    portalWin.contentView.addChildView(contentView);
    portalWin.loadFile(path.join(__dirname, 'portal-toolbar.html'));
    layout();

    contentView.webContents.setWindowOpenHandler(({ url: popUrl }) => {
      if (/^https?:\/\//i.test(popUrl)) {
        contentView.webContents.loadURL(popUrl).catch(() => {});
      }
      return { action: 'deny' };
    });

    contentView.webContents.on('did-navigate', pushUiState);
    contentView.webContents.on('did-navigate-in-page', pushUiState);
    contentView.webContents.on('page-title-updated', pushUiState);
    portalWin.on('resize', layout);
    portalWin.on('closed', () => {
      portalWin = null;
      contentView = null;
      bannerOpen = false;
    });

    contentView.webContents.loadURL(startUrl).catch(() => {});
    return { ok: true };
  }

  return { open };
}

module.exports = { createPortalBrowserController };

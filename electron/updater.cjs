'use strict';
/**
 * Automatic App Updater via GitHub Releases (Karahan-code/Test):
 *  - Installed NSIS Setup build: uses electron-updater (autoDownload = false, unsigned community-build safe).
 *  - Portable build (process.env.PORTABLE_EXECUTABLE_FILE) or unpackaged dev manual check:
 *    queries GitHub Releases API to detect newer versions and open the release page externally.
 */
const { app } = require('electron');

const GH_OWNER = 'Karahan-code';
const GH_REPO = 'Test';
const GH_LATEST_API = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/releases/latest`;
const GH_RELEASES_URL = `https://github.com/${GH_OWNER}/${GH_REPO}/releases/latest`;

function parseSemver(raw) {
  const clean = String(raw || '').trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function normalizeReleaseNotes(notes) {
  if (!notes) return '';
  if (typeof notes === 'string') return notes.trim();
  if (Array.isArray(notes)) {
    return notes
      .map((n) => (typeof n === 'string' ? n : n?.note || ''))
      .filter(Boolean)
      .join('\n\n')
      .trim();
  }
  return '';
}

function createUpdater({ sendStatus }) {
  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
  const isPackaged = app.isPackaged;
  const currentVersion = app.getVersion() || '1.6.0';

  let autoUpdater = null;
  let state = {
    state: 'idle', // idle | checking | available | not-available | downloading | downloaded | error
    isPortable,
    isPackaged,
    currentVersion,
    version: null,
    releaseNotes: '',
    releaseUrl: GH_RELEASES_URL,
    percent: 0,
    checkedAt: null,
    error: null,
  };

  const emit = (patch) => {
    state = { ...state, ...patch };
    sendStatus?.(state);
    return state;
  };

  // Wire electron-updater ONLY for installed NSIS Setup packaged builds
  if (isPackaged && !isPortable) {
    try {
      const mod = require('electron-updater');
      autoUpdater = mod.autoUpdater;
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.allowPrerelease = false;
      // Avoid signature mismatch errors on unsigned community builds
      if (typeof autoUpdater.verifyUpdateCodeSignature === 'function') {
        autoUpdater.verifyUpdateCodeSignature = async () => null;
      }

      autoUpdater.on('checking-for-update', () => {
        emit({ state: 'checking', error: null, checkedAt: new Date().toISOString() });
      });
      autoUpdater.on('update-available', (info) => {
        emit({
          state: 'available',
          version: info?.version || null,
          releaseNotes: normalizeReleaseNotes(info?.releaseNotes),
          releaseUrl: info?.version
            ? `https://github.com/${GH_OWNER}/${GH_REPO}/releases/tag/v${info.version}`
            : GH_RELEASES_URL,
          percent: 0,
          error: null,
          checkedAt: new Date().toISOString(),
        });
      });
      autoUpdater.on('update-not-available', () => {
        emit({ state: 'not-available', version: null, error: null, checkedAt: new Date().toISOString() });
      });
      autoUpdater.on('download-progress', (prog) => {
        emit({
          state: 'downloading',
          percent: Math.max(0, Math.min(100, Math.round(prog?.percent || 0))),
          error: null,
        });
      });
      autoUpdater.on('update-downloaded', (info) => {
        emit({
          state: 'downloaded',
          version: info?.version || state.version,
          releaseNotes: normalizeReleaseNotes(info?.releaseNotes) || state.releaseNotes,
          percent: 100,
          error: null,
        });
      });
      autoUpdater.on('error', (err) => {
        emit({
          state: 'error',
          error: String(err?.message || err || 'Update error').slice(0, 200),
          checkedAt: new Date().toISOString(),
        });
      });
    } catch (err) {
      console.warn('[updater] electron-updater unavailable, falling back to GitHub API:', err.message || err);
      autoUpdater = null;
    }
  }

  async function checkViaGithubApi() {
    emit({ state: 'checking', error: null, checkedAt: new Date().toISOString() });
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      let res;
      try {
        res = await fetch(GH_LATEST_API, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `Test-Desktop-App/${currentVersion}`,
          },
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (res.status === 404) {
        return emit({ state: 'not-available', version: null, error: null, checkedAt: new Date().toISOString() });
      }
      if (!res.ok) {
        throw new Error(`GitHub API HTTP ${res.status}`);
      }
      const data = await res.json();
      const latestTag = String(data?.tag_name || data?.name || '').trim();
      const latestVer = latestTag.replace(/^v/i, '');
      const notes = String(data?.body || '').trim();
      const url = String(data?.html_url || GH_RELEASES_URL);

      if (latestVer && compareSemver(latestVer, currentVersion) > 0) {
        return emit({
          state: 'available',
          version: latestVer,
          releaseNotes: notes,
          releaseUrl: url,
          error: null,
          checkedAt: new Date().toISOString(),
        });
      }
      return emit({
        state: 'not-available',
        version: null,
        releaseNotes: notes,
        releaseUrl: url,
        error: null,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      return emit({
        state: 'error',
        error: String(err?.message || err || 'Network error').slice(0, 200),
        checkedAt: new Date().toISOString(),
      });
    }
  }

  async function checkForUpdates({ silent = false } = {}) {
    if (autoUpdater) {
      try {
        await autoUpdater.checkForUpdates();
        return { ok: true, status: state };
      } catch (err) {
        const msg = String(err?.message || err || 'Update check failed').slice(0, 200);
        if (!silent) emit({ state: 'error', error: msg, checkedAt: new Date().toISOString() });
        return { ok: false, error: msg, status: state };
      }
    }
    const next = await checkViaGithubApi();
    if (silent && next.state === 'error') {
      emit({ state: 'idle', error: null });
    }
    return { ok: next.state !== 'error', status: state, error: next.error };
  }

  async function downloadUpdate() {
    if (!autoUpdater) {
      return { ok: false, portable: true, releaseUrl: state.releaseUrl || GH_RELEASES_URL };
    }
    try {
      emit({ state: 'downloading', percent: 0, error: null });
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      const msg = String(err?.message || err || 'Download failed').slice(0, 200);
      emit({ state: 'error', error: msg });
      return { ok: false, error: msg };
    }
  }

  function installUpdate() {
    if (autoUpdater && state.state === 'downloaded') {
      autoUpdater.quitAndInstall(false, true);
      return { ok: true };
    }
    return { ok: false };
  }

  function getInfo() {
    return {
      ...state,
      isPortable,
      isPackaged,
      currentVersion,
      canAutoInstall: Boolean(autoUpdater),
    };
  }

  return { checkForUpdates, downloadUpdate, installUpdate, getInfo, isPortable, isPackaged };
}

module.exports = { createUpdater, compareSemver };

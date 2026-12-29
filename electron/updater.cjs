'use strict';
/**
 * App Update Checker via GitHub Releases (Karahan-code/Test):
 *  - Checks https://api.github.com/repos/Karahan-code/Test/releases/latest cleanly for BOTH Setup & Portable builds.
 *  - Never silently auto-downloads installers in the background.
 *  - Directs users to https://karahan-code.github.io/Test/ ("Siteden İndir ↗ / Download from Website ↗")
 *    with release notes preview and a secondary link to GitHub Releases.
 */
const { app } = require('electron');

const GH_OWNER = 'Karahan-code';
const GH_REPO = 'Test';
const GH_LATEST_API = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/releases/latest`;
const GH_RELEASES_URL = `https://github.com/${GH_OWNER}/${GH_REPO}/releases/latest`;
const WEBSITE_URL = 'https://karahan-code.github.io/Test/';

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

function createUpdater({ sendStatus }) {
  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
  const isPackaged = app.isPackaged;
  const currentVersion = app.getVersion() || '1.8.0';

  let state = {
    state: 'idle', // idle | checking | available | not-available | error
    isPortable,
    isPackaged,
    currentVersion,
    version: null,
    releaseNotes: '',
    releaseUrl: GH_RELEASES_URL,
    websiteUrl: WEBSITE_URL,
    checkedAt: null,
    error: null,
  };

  const emit = (patch) => {
    state = { ...state, ...patch };
    sendStatus?.(state);
    return state;
  };

  async function checkForUpdates({ silent = false } = {}) {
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
        return {
          ok: true,
          status: emit({ state: 'not-available', version: null, error: null, checkedAt: new Date().toISOString() }),
        };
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
        return {
          ok: true,
          status: emit({
            state: 'available',
            version: latestVer,
            releaseNotes: notes,
            releaseUrl: url,
            websiteUrl: WEBSITE_URL,
            error: null,
            checkedAt: new Date().toISOString(),
          }),
        };
      }
      return {
        ok: true,
        status: emit({
          state: 'not-available',
          version: null,
          releaseNotes: notes,
          releaseUrl: url,
          websiteUrl: WEBSITE_URL,
          error: null,
          checkedAt: new Date().toISOString(),
        }),
      };
    } catch (err) {
      const msg = String(err?.message || err || 'Network error').slice(0, 200);
      if (silent) {
        emit({ state: 'idle', error: null });
      } else {
        emit({ state: 'error', error: msg, checkedAt: new Date().toISOString() });
      }
      return { ok: false, error: msg, status: state };
    }
  }

  // Redirects both Setup & Portable users to https://karahan-code.github.io/Test/
  async function downloadUpdate() {
    return {
      ok: true,
      redirectWebsite: true,
      websiteUrl: WEBSITE_URL,
      releaseUrl: state.releaseUrl || GH_RELEASES_URL,
    };
  }

  function installUpdate() {
    return { ok: false, redirectWebsite: true, websiteUrl: WEBSITE_URL };
  }

  function getInfo() {
    return {
      ...state,
      isPortable,
      isPackaged,
      currentVersion,
      websiteUrl: WEBSITE_URL,
    };
  }

  return { checkForUpdates, downloadUpdate, installUpdate, getInfo, isPortable, isPackaged, WEBSITE_URL };
}

module.exports = { createUpdater, compareSemver, WEBSITE_URL };

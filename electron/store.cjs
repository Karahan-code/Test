'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

const DEFAULT_DB = () => ({
  version: 1,
  folders: [],
  tests: [],
  settings: {
    theme: 'dark',
    lang: null,
    aiProvider: 'gemini',
    apiKey: '',
    aiModel: '',
    parseMode: 'local',
    sidebarCollapsed: false,
  },
});

const file = () => path.join(app.getPath('userData'), 'data.json');

async function load() {
  try {
    const raw = JSON.parse(await fs.promises.readFile(file(), 'utf8'));
    const base = DEFAULT_DB();
    const db = { ...base, ...raw, settings: { ...base.settings, ...(raw.settings || {}) } };
    if (db.settings.apiKeyEnc) {
      try {
        db.settings.apiKey = safeStorage.decryptString(Buffer.from(db.settings.apiKeyEnc, 'base64'));
      } catch {
        db.settings.apiKey = '';
      }
    }
    delete db.settings.apiKeyEnc;
    return db;
  } catch {
    return DEFAULT_DB();
  }
}

let writing = Promise.resolve();

function save(db) {
  const out = JSON.parse(JSON.stringify(db));
  const s = out.settings || (out.settings = {});
  if (s.apiKey && safeStorage.isEncryptionAvailable()) {
    s.apiKeyEnc = safeStorage.encryptString(s.apiKey).toString('base64');
    delete s.apiKey;
  } else {
    delete s.apiKeyEnc;
  }
  const target = file();
  const tmp = target + '.tmp';
  // serialize writes so they never interleave
  writing = writing
    .catch(() => {})
    .then(async () => {
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.writeFile(tmp, JSON.stringify(out, null, 2), 'utf8');
      await fs.promises.rename(tmp, target);
    });
  return writing;
}

module.exports = { load, save, filePath: file };

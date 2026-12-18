'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

const DEFAULT_API_KEYS = () => ({
  gemini: '',
  openrouter: '',
  groq: '',
  openai: '',
});

const DEFAULT_AI_MODELS = () => ({
  gemini: 'gemini-2.5-flash',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  groq: 'llama-3.3-70b-versatile',
  openai: 'gpt-4o-mini',
  ollama: '',
});

const DEFAULT_DB = () => ({
  version: 2,
  folders: [],
  tests: [],
  settings: {
    theme: 'dark',
    lang: null,
    aiProvider: 'gemini',
    apiKeys: DEFAULT_API_KEYS(),
    aiModels: DEFAULT_AI_MODELS(),
    ollamaBaseUrl: 'http://localhost:11434',
    parseMode: 'local',
    sidebarCollapsed: false,
  },
});

const file = () => path.join(app.getPath('userData'), 'data.json');

function decryptSafe(b64) {
  if (!b64) return '';
  try {
    return safeStorage.decryptString(Buffer.from(b64, 'base64'));
  } catch {
    return '';
  }
}

async function load() {
  try {
    const raw = JSON.parse(await fs.promises.readFile(file(), 'utf8'));
    const base = DEFAULT_DB();
    const rawSettings = raw.settings || {};
    const settings = {
      ...base.settings,
      ...rawSettings,
      apiKeys: { ...DEFAULT_API_KEYS(), ...(rawSettings.apiKeys || {}) },
      aiModels: { ...DEFAULT_AI_MODELS(), ...(rawSettings.aiModels || {}) },
      ollamaBaseUrl: rawSettings.ollamaBaseUrl || 'http://localhost:11434',
    };

    // Decrypt per-provider encrypted API keys
    if (rawSettings.apiKeysEnc && typeof rawSettings.apiKeysEnc === 'object') {
      for (const [prov, enc] of Object.entries(rawSettings.apiKeysEnc)) {
        const plain = decryptSafe(enc);
        if (plain) settings.apiKeys[prov] = plain;
      }
    }

    // Backwards-compatible migration from v1 single apiKey / apiKeyEnc / aiModel
    const activeProv = settings.aiProvider || 'gemini';
    if (rawSettings.apiKeyEnc) {
      const legacyKey = decryptSafe(rawSettings.apiKeyEnc);
      if (legacyKey && !settings.apiKeys[activeProv]) settings.apiKeys[activeProv] = legacyKey;
    } else if (rawSettings.apiKey && !settings.apiKeys[activeProv]) {
      settings.apiKeys[activeProv] = String(rawSettings.apiKey);
    }
    if (rawSettings.aiModel && !rawSettings.aiModels?.[activeProv]) {
      settings.aiModels[activeProv] = String(rawSettings.aiModel);
    }

    delete settings.apiKey;
    delete settings.apiKeyEnc;
    delete settings.apiKeysEnc;
    delete settings.aiModel;

    return { ...base, ...raw, version: 2, settings };
  } catch {
    return DEFAULT_DB();
  }
}

let writing = Promise.resolve();

function save(db) {
  const out = JSON.parse(JSON.stringify(db));
  const s = out.settings || (out.settings = {});
  const keys = s.apiKeys && typeof s.apiKeys === 'object' ? s.apiKeys : {};
  const canEncrypt = safeStorage.isEncryptionAvailable();

  if (canEncrypt) {
    const enc = {};
    for (const [prov, val] of Object.entries(keys)) {
      const trimmed = typeof val === 'string' ? val.trim() : '';
      if (trimmed) enc[prov] = safeStorage.encryptString(trimmed).toString('base64');
    }
    s.apiKeysEnc = enc;
    delete s.apiKeys;
  } else {
    delete s.apiKeysEnc;
  }
  delete s.apiKey;
  delete s.apiKeyEnc;
  delete s.aiModel;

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

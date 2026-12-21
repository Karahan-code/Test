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
  openai: 'gpt-4.1-mini',
  ollama: '',
});

const DEFAULT_DB = () => ({
  version: 6,
  folders: [],
  tests: [],
  questionStats: {},
  mixAttempts: [],
  settings: {
    theme: 'dark',
    lang: null,
    soundEnabled: true,
    soundVolume: 40,
    autoCheckUpdates: true,
    lastUpdateCheck: null,
    examPreset: 'custom',
    ttsVoice: '',
    ttsRate: 1.0,
    ttsReadOptions: true,
    ttsAutoReadNext: false,
    aiProvider: 'gemini',
    apiKeys: DEFAULT_API_KEYS(),
    aiModels: DEFAULT_AI_MODELS(),
    ollamaBaseUrl: 'http://localhost:11434',
    parseMode: 'local',
    maxScore: 100,
    penaltyRule: 4,
    targetScore: 50,
    dailyGoal: 50,
    examCountdown: { title: '', date: '' },
    showGoalStrip: true,
    viewMode: 'cards',
    sortBy: 'name',
    sortDir: 'asc',
    sidebarCollapsed: false,
    sidebarWidth: 260,
    expandedFolderIds: [],
  },
});

const file = () => path.join(app.getPath('userData'), 'data.json');

/** Synchronously reads saved theme & language before window creation (prevents dark-mode white flash). */
function readInitialPrefsSync() {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'));
    const theme = raw?.settings?.theme === 'light' ? 'light' : 'dark';
    const savedLang = raw?.settings?.lang;
    const lang = savedLang === 'tr' || savedLang === 'en'
      ? savedLang
      : (app.getLocale?.() || 'en').toLowerCase().startsWith('tr')
        ? 'tr'
        : 'en';
    const autoCheckUpdates = raw?.settings?.autoCheckUpdates !== false;
    return { theme, lang, autoCheckUpdates };
  } catch {
    const lang = (app.getLocale?.() || 'en').toLowerCase().startsWith('tr') ? 'tr' : 'en';
    return { theme: 'dark', lang, autoCheckUpdates: true };
  }
}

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
      soundEnabled: rawSettings.soundEnabled !== false,
      soundVolume:
        typeof rawSettings.soundVolume === 'number' && Number.isFinite(rawSettings.soundVolume)
          ? Math.max(0, Math.min(100, rawSettings.soundVolume))
          : 40,
      autoCheckUpdates: rawSettings.autoCheckUpdates !== false,
      lastUpdateCheck: rawSettings.lastUpdateCheck || null,
      examPreset: ['aof', 'kpss', 'yks', 'custom'].includes(rawSettings.examPreset) ? rawSettings.examPreset : 'custom',
      ttsVoice: typeof rawSettings.ttsVoice === 'string' ? rawSettings.ttsVoice : '',
      ttsRate:
        typeof rawSettings.ttsRate === 'number' && Number.isFinite(rawSettings.ttsRate)
          ? Math.max(0.5, Math.min(2, rawSettings.ttsRate))
          : 1.0,
      ttsReadOptions: rawSettings.ttsReadOptions !== false,
      ttsAutoReadNext: !!rawSettings.ttsAutoReadNext,
      targetScore:
        typeof rawSettings.targetScore === 'number' && Number.isFinite(rawSettings.targetScore) && rawSettings.targetScore > 0
          ? rawSettings.targetScore
          : 50,
      dailyGoal:
        typeof rawSettings.dailyGoal === 'number' && Number.isFinite(rawSettings.dailyGoal) && rawSettings.dailyGoal >= 1
          ? Math.min(1000, Math.round(rawSettings.dailyGoal))
          : 50,
      examCountdown:
        rawSettings.examCountdown && typeof rawSettings.examCountdown === 'object'
          ? {
              title: typeof rawSettings.examCountdown.title === 'string' ? rawSettings.examCountdown.title : '',
              date: typeof rawSettings.examCountdown.date === 'string' ? rawSettings.examCountdown.date : '',
            }
          : { title: '', date: '' },
      showGoalStrip: rawSettings.showGoalStrip !== false,
      sidebarWidth:
        typeof rawSettings.sidebarWidth === 'number' && Number.isFinite(rawSettings.sidebarWidth)
          ? Math.max(220, Math.min(420, Math.round(rawSettings.sidebarWidth)))
          : 260,
      expandedFolderIds: Array.isArray(rawSettings.expandedFolderIds)
        ? [...new Set(rawSettings.expandedFolderIds.map(String))]
        : [],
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

    // Seamless v3-v6 migration: normalize nested folder fields (parentId, color, icon, iconColor, createdAt)
    const rawFolders = Array.isArray(raw.folders) ? raw.folders : [];
    const folderIds = new Set(rawFolders.map((f) => f.id));
    const folders = rawFolders.map((f) => ({
      ...f,
      parentId: f.parentId && f.parentId !== f.id && folderIds.has(f.parentId) ? f.parentId : null,
      color: typeof f.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(f.color) ? f.color : '#4285F4',
      icon: typeof f.icon === 'string' && f.icon.trim() ? f.icon.trim() : 'folder',
      iconColor: typeof f.iconColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(f.iconColor) ? f.iconColor : '',
      createdAt: f.createdAt || new Date().toISOString(),
    }));

    // Seamless v4/v5 migration: tests & question metadata (isCancelled, sourcePageIndex, images, userNote)
    const rawTests = Array.isArray(raw.tests) ? raw.tests : [];
    const tests = rawTests.map((tst) => ({
      ...tst,
      sourcePdfPath: typeof tst.sourcePdfPath === 'string' ? tst.sourcePdfPath : '',
      sourceBookletLabel: typeof tst.sourceBookletLabel === 'string' ? tst.sourceBookletLabel : '',
      sourceBookletIndex: Number.isInteger(tst.sourceBookletIndex) ? tst.sourceBookletIndex : 0,
      attempts: Array.isArray(tst.attempts) ? tst.attempts : [],
      questions: Array.isArray(tst.questions)
        ? tst.questions.map((q) => ({
            ...q,
            starred: !!q.starred,
            isCancelled: !!q.isCancelled,
            sourcePageIndex: Number.isInteger(q.sourcePageIndex) ? q.sourcePageIndex : null,
            questionImage: typeof q.questionImage === 'string' ? q.questionImage : '',
            optionImages: q.optionImages && typeof q.optionImages === 'object' && !Array.isArray(q.optionImages) ? q.optionImages : {},
            userNote: typeof q.userNote === 'string' ? q.userNote : '',
          }))
        : [],
    }));

    const questionStats =
      raw.questionStats && typeof raw.questionStats === 'object' && !Array.isArray(raw.questionStats)
        ? raw.questionStats
        : {};
    const mixAttempts = Array.isArray(raw.mixAttempts) ? raw.mixAttempts : [];

    return { ...base, ...raw, version: 6, folders, tests, questionStats, mixAttempts, settings };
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

module.exports = { load, save, filePath: file, readInitialPrefsSync };

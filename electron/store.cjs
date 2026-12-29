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

const DEFAULT_GRADE_SCALE = () => [
  { letter: 'AA', minScore: 84, points: 4.0 },
  { letter: 'AB', minScore: 77, points: 3.7 },
  { letter: 'BA', minScore: 71, points: 3.3 },
  { letter: 'BB', minScore: 66, points: 3.0 },
  { letter: 'BC', minScore: 61, points: 2.7 },
  { letter: 'CB', minScore: 56, points: 2.3 },
  { letter: 'CC', minScore: 50, points: 2.0 },
  { letter: 'CD', minScore: 46, points: 1.7 },
  { letter: 'DC', minScore: 40, points: 1.3 },
  { letter: 'DD', minScore: 33, points: 1.0 },
  { letter: 'FF', minScore: 0, points: 0.0 },
];

const DEFAULT_PORTAL_BOOKMARKS = () => [
  { title: 'eKampüs', url: 'https://ekampus.anadolu.edu.tr' },
  { title: 'AOSDESTEK', url: 'https://aosdestek.anadolu.edu.tr' },
];

const DEFAULT_DB = () => ({
  version: 7,
  folders: [],
  tests: [],
  courses: [],
  questionStats: {},
  mixAttempts: [],
  inProgressSessions: {},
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
    quizFontSize: 'md',
    shuffleRegularQuestions: false,
    shuffleRegularOptions: false,
    gradeScale: DEFAULT_GRADE_SCALE(),
    defaultMidtermWeight: 30,
    defaultFinalWeight: 70,
    targetCredits: 120,
    portalBookmarks: DEFAULT_PORTAL_BOOKMARKS(),
    viewMode: 'cards',
    sortBy: 'name',
    sortDir: 'asc',
    sidebarCollapsed: false,
    sidebarWidth: 260,
    expandedFolderIds: [],
  },
});

const file = () => path.join(app.getPath('userData'), 'data.json');
const backupsDir = () => path.join(app.getPath('userData'), 'backups');
const MAX_AUTO_BACKUPS = 5;
const STARTUP_BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Synchronously reads saved theme & language before window creation (prevents dark-mode white flash). */
function readInitialPrefsSync() {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'));
    const theme = raw?.settings?.theme === 'light' ? 'light' : 'dark';
    const savedLang = raw?.settings?.lang;
    const lang =
      savedLang === 'tr' || savedLang === 'en'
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

function normalizeGradeScale(rawScale) {
  if (!Array.isArray(rawScale) || rawScale.length < 2) return DEFAULT_GRADE_SCALE();
  const valid = rawScale
    .filter((r) => r && typeof r.letter === 'string' && r.letter.trim())
    .map((r) => {
      const rawPts = r.points !== undefined ? r.points : r.gpa;
      return {
        letter: r.letter.trim().toUpperCase().slice(0, 4),
        minScore: Number.isFinite(Number(r.minScore)) ? Math.max(0, Math.min(100, Number(r.minScore))) : 0,
        points: Number.isFinite(Number(rawPts)) ? Math.max(0, Math.min(4, Number(rawPts))) : 0,
      };
    })
    .sort((a, b) => b.minScore - a.minScore);
  return valid.length >= 2 ? valid : DEFAULT_GRADE_SCALE();
}

function normalizeCourse(c, folderIds) {
  const numOrNull = (v) =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v))
      ? null
      : Math.max(0, Math.min(100, Number(v)));
  const extras = Array.isArray(c.extraComponents)
    ? c.extraComponents
        .filter((e) => e && typeof e === 'object')
        .map((e) => ({
          id: String(e.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`),
          label: String(e.label || e.name || '').trim() || 'Ödev',
          weight: Number.isFinite(Number(e.weight)) ? Math.max(0, Math.min(100, Number(e.weight))) : 0,
          score: numOrNull(e.score),
        }))
    : [];
  const validStatus = ['completed', 'active', 'planned', 'failed'].includes(c.status) ? c.status : 'active';
  const rawLabel = typeof c.termLabel === 'string' && c.termLabel.trim() ? c.termLabel.trim() : typeof c.term === 'string' && c.term.trim() ? c.term.trim() : '';
  const inferredIdx = Number.isFinite(Number(c.termIndex)) && Number(c.termIndex) >= 1
    ? Math.round(Number(c.termIndex))
    : Number((rawLabel.match(/(\d+)/) || [])[1]) || 1;
  return {
    id: String(c.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`),
    name: String(c.name || '').trim() || 'Ders',
    code: typeof c.code === 'string' ? c.code.trim() : '',
    termIndex: inferredIdx,
    termLabel: rawLabel || `${inferredIdx}. Dönem`,
    credits: Number.isFinite(Number(c.credits)) && Number(c.credits) >= 0 ? Number(c.credits) : 5,
    status: validStatus,
    midterm: numOrNull(c.midterm),
    final: numOrNull(c.final),
    resit: numOrNull(c.resit),
    summerSchool: numOrNull(c.summerSchool !== undefined ? c.summerSchool : c.summerOrMakeup),
    summerSchoolFull: !!c.summerSchoolFull,
    midtermWeight: Number.isFinite(Number(c.midtermWeight)) ? Math.max(0, Math.min(100, Number(c.midtermWeight))) : 30,
    finalWeight: Number.isFinite(Number(c.finalWeight)) ? Math.max(0, Math.min(100, Number(c.finalWeight))) : 70,
    extraComponents: extras,
    manualLetterGrade: typeof c.manualLetterGrade === 'string' ? c.manualLetterGrade.trim().toUpperCase() : '',
    isRepeatedFromId: typeof c.isRepeatedFromId === 'string' && c.isRepeatedFromId ? c.isRepeatedFromId : null,
    linkedFolderId: c.linkedFolderId && folderIds.has(c.linkedFolderId) ? c.linkedFolderId : null,
    color: typeof c.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c.color) ? c.color : '#4285F4',
    icon: typeof c.icon === 'string' && c.icon.trim() ? c.icon.trim() : 'book-open',
    createdAt: c.createdAt || new Date().toISOString(),
  };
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
      quizFontSize: ['sm', 'md', 'lg', 'xl'].includes(rawSettings.quizFontSize) ? rawSettings.quizFontSize : 'md',
      shuffleRegularQuestions: !!rawSettings.shuffleRegularQuestions,
      shuffleRegularOptions: !!rawSettings.shuffleRegularOptions,
      gradeScale: normalizeGradeScale(rawSettings.gradeScale),
      defaultMidtermWeight:
        Number.isFinite(Number(rawSettings.defaultMidtermWeight))
          ? Math.max(0, Math.min(100, Number(rawSettings.defaultMidtermWeight)))
          : 30,
      defaultFinalWeight:
        Number.isFinite(Number(rawSettings.defaultFinalWeight))
          ? Math.max(0, Math.min(100, Number(rawSettings.defaultFinalWeight)))
          : 70,
      targetCredits:
        Number.isFinite(Number(rawSettings.targetCredits)) && Number(rawSettings.targetCredits) > 0
          ? Math.round(Number(rawSettings.targetCredits))
          : 120,
      portalBookmarks:
        Array.isArray(rawSettings.portalBookmarks) && rawSettings.portalBookmarks.length
          ? rawSettings.portalBookmarks
              .filter((b) => b && typeof b.url === 'string' && /^https?:\/\//i.test(b.url))
              .map((b) => ({ title: String(b.title || b.url).trim(), url: b.url.trim() }))
          : DEFAULT_PORTAL_BOOKMARKS(),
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
    if (rawSettings.aiModel && !settings.aiModels?.[activeProv]) {
      settings.aiModels[activeProv] = String(rawSettings.aiModel);
    }

    delete settings.apiKey;
    delete settings.apiKeyEnc;
    delete settings.apiKeysEnc;
    delete settings.aiModel;

    // Seamless v3-v7 migration: normalize nested folder fields (parentId, color, icon, iconColor, createdAt)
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

    // Seamless v4-v7 migration: tests & question metadata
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
            optionImages:
              q.optionImages && typeof q.optionImages === 'object' && !Array.isArray(q.optionImages)
                ? q.optionImages
                : {},
            userNote: typeof q.userNote === 'string' ? q.userNote : '',
          }))
        : [],
    }));

    const courses = Array.isArray(raw.courses) ? raw.courses.map((c) => normalizeCourse(c, folderIds)) : [];

    const questionStats =
      raw.questionStats && typeof raw.questionStats === 'object' && !Array.isArray(raw.questionStats)
        ? raw.questionStats
        : {};
    const mixAttempts = Array.isArray(raw.mixAttempts) ? raw.mixAttempts : [];
    const inProgressSessions =
      raw.inProgressSessions && typeof raw.inProgressSessions === 'object' && !Array.isArray(raw.inProgressSessions)
        ? raw.inProgressSessions
        : {};

    return {
      ...base,
      ...raw,
      version: 7,
      folders,
      tests,
      courses,
      questionStats,
      mixAttempts,
      inProgressSessions,
      settings,
    };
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
  writing = writing
    .catch(() => {})
    .then(async () => {
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.writeFile(tmp, JSON.stringify(out, null, 2), 'utf8');
      await fs.promises.rename(tmp, target);
    });
  return writing;
}

// ---------------------------------------------------------------------------
// Rotating Local Auto-Backups (userData/backups/, max 5 snapshots, ZERO API keys)
// ---------------------------------------------------------------------------

function stripSecretsForBackup(db) {
  const clone = JSON.parse(JSON.stringify(db || DEFAULT_DB()));
  const s = clone.settings || (clone.settings = {});
  s.apiKeys = DEFAULT_API_KEYS();
  delete s.apiKeysEnc;
  delete s.apiKey;
  delete s.apiKeyEnc;
  // Strip local sourcePdfPath for cleanliness
  if (Array.isArray(clone.tests)) {
    for (const t of clone.tests) {
      if (t && typeof t === 'object') delete t.sourcePdfPath;
    }
  }
  return {
    format: 'testpack',
    schemaVersion: 3,
    appVersion: (app.getVersion && app.getVersion()) || '1.8.0',
    kind: 'full',
    exportedAt: new Date().toISOString(),
    folders: Array.isArray(clone.folders) ? clone.folders : [],
    tests: Array.isArray(clone.tests) ? clone.tests : [],
    courses: Array.isArray(clone.courses) ? clone.courses : [],
    questionStats: clone.questionStats && typeof clone.questionStats === 'object' ? clone.questionStats : {},
    mixAttempts: Array.isArray(clone.mixAttempts) ? clone.mixAttempts : [],
    scoring: {
      maxScore: Number(s.maxScore) > 0 ? Number(s.maxScore) : 100,
      penaltyRule: Number(s.penaltyRule) >= 0 ? Number(s.penaltyRule) : 4,
      examPreset: s.examPreset || 'custom',
      targetScore: Number(s.targetScore) > 0 ? Number(s.targetScore) : 50,
      gradeScale: normalizeGradeScale(s.gradeScale),
      defaultMidtermWeight: Number.isFinite(Number(s.defaultMidtermWeight)) ? Number(s.defaultMidtermWeight) : 30,
      defaultFinalWeight: Number.isFinite(Number(s.defaultFinalWeight)) ? Number(s.defaultFinalWeight) : 70,
      targetCredits: Number(s.targetCredits) > 0 ? Number(s.targetCredits) : 120,
    },
  };
}

function formatBackupStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(
    date.getMinutes()
  )}-${pad(date.getSeconds())}`;
}

async function listAutoBackups() {
  const dir = backupsDir();
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    const entries = await fs.promises.readdir(dir);
    const items = [];
    for (const name of entries) {
      if (!/^backup-.*\.json$/i.test(name)) continue;
      const full = path.join(dir, name);
      try {
        const stat = await fs.promises.stat(full);
        if (!stat.isFile()) continue;
        let folderCount = 0;
        let testCount = 0;
        let courseCount = 0;
        let exportedAt = stat.mtime.toISOString();
        try {
          const parsed = JSON.parse(await fs.promises.readFile(full, 'utf8'));
          folderCount = Array.isArray(parsed.folders) ? parsed.folders.length : 0;
          testCount = Array.isArray(parsed.tests) ? parsed.tests.length : 0;
          courseCount = Array.isArray(parsed.courses) ? parsed.courses.length : 0;
          if (parsed.exportedAt) exportedAt = parsed.exportedAt;
        } catch {
          /* partial metadata ok */
        }
        items.push({
          fileName: name,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          date: exportedAt,
          folderCount,
          testCount,
          courseCount,
        });
      } catch {
        /* ignore unreadable file */
      }
    }
    return items.sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

async function createAutoBackup(dbOverride = null) {
  const dir = backupsDir();
  await fs.promises.mkdir(dir, { recursive: true });
  const db = dbOverride || (await load());
  const payload = stripSecretsForBackup(db);
  const fileName = `backup-${formatBackupStamp(new Date())}.json`;
  const target = path.join(dir, fileName);
  const json = JSON.stringify(payload, null, 2);
  await fs.promises.writeFile(target, json, 'utf8');

  // Prune oldest beyond MAX_AUTO_BACKUPS (keep latest 5)
  const all = await listAutoBackups();
  if (all.length > MAX_AUTO_BACKUPS) {
    const doomed = all.slice(MAX_AUTO_BACKUPS);
    for (const item of doomed) {
      await fs.promises.unlink(path.join(dir, item.fileName)).catch(() => {});
    }
  }
  return { ok: true, fileName, list: await listAutoBackups() };
}

async function maybeRunStartupAutoBackup() {
  try {
    const db = await load();
    const hasContent =
      (db.tests && db.tests.length > 0) ||
      (db.folders && db.folders.length > 0) ||
      (db.courses && db.courses.length > 0);
    if (!hasContent) return { ok: true, skipped: true };

    const existing = await listAutoBackups();
    if (existing.length > 0) {
      const latest = existing[0];
      const ageMs = Date.now() - latest.mtimeMs;
      let dataMtimeMs = 0;
      try {
        dataMtimeMs = (await fs.promises.stat(file())).mtimeMs;
      } catch {
        /* ignore */
      }
      const dataChanged = dataMtimeMs > latest.mtimeMs + 1500;
      if (ageMs < STARTUP_BACKUP_INTERVAL_MS && !dataChanged) {
        return { ok: true, skipped: true };
      }
    }
    return await createAutoBackup(db);
  } catch (err) {
    console.warn('[backup] Startup auto-backup failed:', err.message || err);
    return { ok: false, error: String(err.message || err) };
  }
}

async function readAutoBackup(fileName) {
  const safeName = path.basename(String(fileName || ''));
  if (!/^backup-.*\.json$/i.test(safeName)) {
    return { ok: false, error: 'Invalid backup file name' };
  }
  const full = path.join(backupsDir(), safeName);
  try {
    const content = await fs.promises.readFile(full, 'utf8');
    return { ok: true, fileName: safeName, content };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}

module.exports = {
  load,
  save,
  filePath: file,
  backupsDir,
  readInitialPrefsSync,
  stripSecretsForBackup,
  listAutoBackups,
  createAutoBackup,
  maybeRunStartupAutoBackup,
  readAutoBackup,
  DEFAULT_GRADE_SCALE,
  DEFAULT_PORTAL_BOOKMARKS,
};

/**
 * .testpack backup & sharing engine.
 * SECURITY GUARANTEE:
 *  - NEVER serializes or imports API keys, encrypted keys, or AI credentials.
 *  - STRIPS local absolute `sourcePdfPath` from exported tests so no local user paths leak.
 *  - PRESERVES cropped `questionImage`, `optionImages`, `userNote`, `isCancelled`, `starred`, hints & explanations.
 */
import { cleanQuestion, DEFAULT_FOLDER_COLOR, getDescendantFolderIds, uid } from './utils.js';

const SAFE_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function sanitizeFolder(f) {
  return {
    id: String(f.id || uid()),
    name: String(f.name || 'Folder').trim() || 'Folder',
    parentId: f.parentId ? String(f.parentId) : null,
    color: typeof f.color === 'string' && SAFE_COLOR_RE.test(f.color) ? f.color : DEFAULT_FOLDER_COLOR,
    icon: typeof f.icon === 'string' && f.icon.trim() ? f.icon.trim() : 'folder',
    iconColor: typeof f.iconColor === 'string' && SAFE_COLOR_RE.test(f.iconColor) ? f.iconColor : '',
    createdAt: f.createdAt || new Date().toISOString(),
  };
}

function sanitizeAttempt(a) {
  return {
    id: String(a.id || uid()),
    date: a.date || new Date().toISOString(),
    mode: a.mode === 'exam' ? 'exam' : 'study',
    kind: a.kind || 'full',
    testName: a.testName ? String(a.testName) : undefined,
    folderIds: Array.isArray(a.folderIds) ? a.folderIds.map(String) : undefined,
    correct: Number(a.correct) || 0,
    wrong: Number(a.wrong) || 0,
    blank: Number(a.blank) || 0,
    total: Number(a.total) || 0,
    net: Number(a.net) || 0,
    score: Number(a.score) || 0,
    maxScore: Number(a.maxScore) > 0 ? Number(a.maxScore) : 100,
    penaltyRule: Number(a.penaltyRule) >= 0 ? Number(a.penaltyRule) : 4,
    durationSec: Number(a.durationSec) || 0,
    answers: a.answers && typeof a.answers === 'object' ? a.answers : {},
  };
}

function sanitizeTest(tst, { includeAttempts = true } = {}) {
  return {
    id: String(tst.id || uid()),
    name: String(tst.name || 'Test').trim() || 'Test',
    folderId: tst.folderId ? String(tst.folderId) : null,
    createdAt: tst.createdAt || new Date().toISOString(),
    // Explicitly omit local absolute `sourcePdfPath` during export/import!
    sourceBookletLabel: typeof tst.sourceBookletLabel === 'string' ? tst.sourceBookletLabel : '',
    sourceBookletIndex: Number.isInteger(tst.sourceBookletIndex) ? tst.sourceBookletIndex : 0,
    questions: (Array.isArray(tst.questions) ? tst.questions : []).map((q) => cleanQuestion(q)),
    attempts: includeAttempts && Array.isArray(tst.attempts) ? tst.attempts.map(sanitizeAttempt) : [],
  };
}

function pickStatsForTests(tests, questionStats) {
  if (!questionStats || typeof questionStats !== 'object') return {};
  const qIds = new Set();
  for (const tst of tests) {
    for (const q of tst.questions || []) qIds.add(q.id);
  }
  const out = {};
  for (const qid of qIds) {
    const st = questionStats[qid];
    if (st && typeof st === 'object') {
      out[qid] = {
        wrongCount: Number(st.wrongCount) || 0,
        correctCount: Number(st.correctCount) || 0,
        lastWrongAt: st.lastWrongAt || null,
        mastered: !!st.mastered,
      };
    }
  }
  return out;
}

/** Export complete library backup (ZERO API keys / local file paths ever included). */
export function buildFullBackupPack(db, appVersion = '1.7.0') {
  const folders = (db.folders || []).map(sanitizeFolder);
  const tests = (db.tests || []).map((t) => sanitizeTest(t, { includeAttempts: true }));
  const questionStats = pickStatsForTests(tests, db.questionStats);
  const mixAttempts = (db.mixAttempts || []).map(sanitizeAttempt);
  return {
    format: 'testpack',
    schemaVersion: 2,
    appVersion,
    kind: 'full',
    exportedAt: new Date().toISOString(),
    folders,
    tests,
    questionStats,
    mixAttempts,
    scoring: {
      maxScore: Number(db.settings?.maxScore) > 0 ? Number(db.settings.maxScore) : 100,
      penaltyRule: Number(db.settings?.penaltyRule) >= 0 ? Number(db.settings.penaltyRule) : 4,
      examPreset: db.settings?.examPreset || 'custom',
    },
  };
}

/** Export a single test cleanly for sharing (hints, explanations, images, notes, starred preserved; zero API keys/paths). */
export function buildTestPack(test, db, appVersion = '1.7.0') {
  const clean = sanitizeTest({ ...test, folderId: null }, { includeAttempts: false });
  return {
    format: 'testpack',
    schemaVersion: 2,
    appVersion,
    kind: 'test',
    exportedAt: new Date().toISOString(),
    folders: [],
    tests: [clean],
    questionStats: {},
    mixAttempts: [],
  };
}

/** Export multiple selected tests cleanly in one .testpack (zero API keys/paths). */
export function buildMultiTestPack(tests, _db, appVersion = '1.7.0') {
  const list = (Array.isArray(tests) ? tests : []).map((t) =>
    sanitizeTest({ ...t, folderId: null }, { includeAttempts: false })
  );
  return {
    format: 'testpack',
    schemaVersion: 2,
    appVersion,
    kind: 'test',
    exportedAt: new Date().toISOString(),
    folders: [],
    tests: list,
    questionStats: {},
    mixAttempts: [],
  };
}

/** Export a folder, its nested subfolders, and all tests inside (zero API keys/paths). */
export function buildFolderPack(folderId, db, appVersion = '1.7.0') {
  const descendants = getDescendantFolderIds(db.folders || [], folderId);
  const folders = (db.folders || [])
    .filter((f) => descendants.has(f.id))
    .map((f) => sanitizeFolder(f.id === folderId ? { ...f, parentId: null } : f));
  const tests = (db.tests || [])
    .filter((t) => t.folderId && descendants.has(t.folderId))
    .map((t) => sanitizeTest(t, { includeAttempts: false }));

  return {
    format: 'testpack',
    schemaVersion: 2,
    appVersion,
    kind: 'folder',
    exportedAt: new Date().toISOString(),
    folders,
    tests,
    questionStats: {},
    mixAttempts: [],
  };
}

/** Safely parses & validates a .testpack / JSON string. Strips any unexpected credential fields or local paths. */
export function parseTestPack(rawText) {
  try {
    const raw = JSON.parse(String(rawText || ''));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid_format' };
    }
    const isPack = raw.format === 'testpack' || Array.isArray(raw.tests) || Array.isArray(raw.folders);
    if (!isPack) return { ok: false, error: 'invalid_format' };

    const folders = Array.isArray(raw.folders) ? raw.folders.map(sanitizeFolder) : [];
    const tests = Array.isArray(raw.tests)
      ? raw.tests.map((t) => sanitizeTest(t, { includeAttempts: raw.kind === 'full' || !raw.format }))
      : [];

    if (!folders.length && !tests.length) {
      return { ok: false, error: 'empty_pack' };
    }

    const kind =
      raw.kind === 'full' || raw.kind === 'folder' || raw.kind === 'test'
        ? raw.kind
        : folders.length > 0 && (raw.scoring || raw.mixAttempts)
          ? 'full'
          : folders.length > 0
            ? 'folder'
            : 'test';

    const questionStats =
      raw.questionStats && typeof raw.questionStats === 'object' && !Array.isArray(raw.questionStats)
        ? pickStatsForTests(tests, raw.questionStats)
        : {};
    const mixAttempts = Array.isArray(raw.mixAttempts) ? raw.mixAttempts.map(sanitizeAttempt) : [];
    const scoring =
      raw.scoring && typeof raw.scoring === 'object'
        ? {
            maxScore: Number(raw.scoring.maxScore) > 0 ? Number(raw.scoring.maxScore) : 100,
            penaltyRule: Number(raw.scoring.penaltyRule) >= 0 ? Number(raw.scoring.penaltyRule) : 4,
            examPreset: raw.scoring.examPreset || 'custom',
          }
        : null;

    const questionCount = tests.reduce((s, t) => s + t.questions.length, 0);
    return {
      ok: true,
      pack: {
        format: 'testpack',
        schemaVersion: raw.schemaVersion || 1,
        appVersion: raw.appVersion || '',
        kind,
        exportedAt: raw.exportedAt || null,
        folders,
        tests,
        questionStats,
        mixAttempts,
        scoring,
      },
      summary: {
        kind,
        folderCount: folders.length,
        testCount: tests.length,
        questionCount,
        exportedAt: raw.exportedAt || null,
        appVersion: raw.appVersion || '',
      },
    };
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
}

/**
 * Applies a validated pack into a cloned db object.
 * - mode === 'replace': replaces library data while PRESERVING local API keys, theme, lang, sound, view settings.
 * - mode === 'merge': remaps colliding IDs cleanly so nothing existing is overwritten.
 */
export function applyTestPackToDb(db, pack, { mode = 'merge', targetFolderId = null } = {}) {
  const next = structuredClone(db);

  if (mode === 'replace') {
    const validFolderIds = new Set(pack.folders.map((f) => f.id));
    next.folders = pack.folders.map((f) => ({
      ...f,
      parentId: f.parentId && f.parentId !== f.id && validFolderIds.has(f.parentId) ? f.parentId : null,
    }));
    next.tests = pack.tests.map((t) => ({
      ...t,
      sourcePdfPath: '',
      folderId: t.folderId && validFolderIds.has(t.folderId) ? t.folderId : null,
    }));
    next.questionStats = { ...(pack.questionStats || {}) };
    next.mixAttempts = [...(pack.mixAttempts || [])];
    if (pack.scoring) {
      next.settings.maxScore = pack.scoring.maxScore;
      next.settings.penaltyRule = pack.scoring.penaltyRule;
      if (pack.scoring.examPreset) next.settings.examPreset = pack.scoring.examPreset;
    }
    return next;
  }

  // Merge mode: remap any colliding IDs cleanly while preserving all internal links
  const existingFolderIds = new Set(next.folders.map((f) => f.id));
  const existingTestIds = new Set(next.tests.map((t) => t.id));
  const existingQuestionIds = new Set();
  for (const tst of next.tests) {
    for (const q of tst.questions || []) existingQuestionIds.add(q.id);
  }

  const folderIdMap = new Map();
  for (const f of pack.folders) {
    const newId = existingFolderIds.has(f.id) ? uid() : f.id;
    folderIdMap.set(f.id, newId);
    existingFolderIds.add(newId);
  }

  const attachParent = targetFolderId && existingFolderIds.has(targetFolderId) ? targetFolderId : null;

  for (const f of pack.folders) {
    const mappedId = folderIdMap.get(f.id);
    const mappedParent = f.parentId && folderIdMap.has(f.parentId) ? folderIdMap.get(f.parentId) : attachParent;
    next.folders.push({
      ...f,
      id: mappedId,
      parentId: mappedParent === mappedId ? null : mappedParent,
    });
  }

  const qIdMap = new Map();
  for (const tst of pack.tests) {
    const newTestId = existingTestIds.has(tst.id) ? uid() : tst.id;
    existingTestIds.add(newTestId);
    const mappedFolder =
      tst.folderId && folderIdMap.has(tst.folderId)
        ? folderIdMap.get(tst.folderId)
        : pack.kind === 'test'
          ? attachParent
          : null;

    const newQuestions = tst.questions.map((q) => {
      const newQid = existingQuestionIds.has(q.id) ? uid() : q.id;
      existingQuestionIds.add(newQid);
      qIdMap.set(q.id, newQid);
      return { ...q, id: newQid };
    });

    const newAttempts = (tst.attempts || []).map((a) => {
      const mappedAnswers = {};
      for (const [oldQid, ans] of Object.entries(a.answers || {})) {
        mappedAnswers[qIdMap.get(oldQid) || oldQid] = ans;
      }
      return { ...a, id: uid(), answers: mappedAnswers };
    });

    next.tests.push({
      ...tst,
      id: newTestId,
      sourcePdfPath: '',
      folderId: mappedFolder,
      questions: newQuestions,
      attempts: newAttempts,
    });
  }

  if (!next.questionStats) next.questionStats = {};
  for (const [oldQid, st] of Object.entries(pack.questionStats || {})) {
    const mappedQid = qIdMap.get(oldQid) || oldQid;
    if (!next.questionStats[mappedQid]) {
      next.questionStats[mappedQid] = { ...st };
    }
  }

  if (!Array.isArray(next.mixAttempts)) next.mixAttempts = [];
  const existingMixIds = new Set(next.mixAttempts.map((a) => a.id));
  for (const a of pack.mixAttempts || []) {
    next.mixAttempts.push({
      ...a,
      id: existingMixIds.has(a.id) ? uid() : a.id,
    });
  }

  return next;
}

export function safeFileSlug(name) {
  return (
    String(name || 'backup')
      .replace(/[<>:"/\\|?*]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 60) || 'backup'
  );
}

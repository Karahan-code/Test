import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppContext, makeT } from './i18n';
import { themes } from './theme';
import { soundEngine } from './sound';
import { applyTestPackToDb } from './testpack';
import { canMoveFolder, DEFAULT_FOLDER_COLOR, getDescendantFolderIds, LETTERS, uid } from './utils';

const api = typeof window !== 'undefined' ? window.api : undefined;

const DEFAULT_GRADE_SCALE = [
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

const fallbackDb = () => ({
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
    apiKeys: { gemini: '', openrouter: '', groq: '', openai: '' },
    aiModels: {
      gemini: 'gemini-2.5-flash',
      openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
      groq: 'llama-3.3-70b-versatile',
      openai: 'gpt-4.1-mini',
      ollama: '',
    },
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
    gradeScale: DEFAULT_GRADE_SCALE,
    defaultMidtermWeight: 30,
    defaultFinalWeight: 70,
    targetCredits: 120,
    portalBookmarks: [
      { title: 'eKampüs', url: 'https://ekampus.anadolu.edu.tr' },
      { title: 'AOSDESTEK', url: 'https://aosdestek.anadolu.edu.tr' },
    ],
    viewMode: 'cards',
    sortBy: 'name',
    sortDir: 'asc',
    sidebarCollapsed: false,
    sidebarWidth: 260,
    expandedFolderIds: [],
  },
});

// Browser fallback (e.g. opening the Vite page in a normal browser) so the UI can still be previewed.
const bridge = api || {
  loadDb: async () => {
    try {
      const parsed = JSON.parse(localStorage.getItem('test-db'));
      if (!parsed) return fallbackDb();
      const base = fallbackDb();
      return {
        ...base,
        ...parsed,
        courses: Array.isArray(parsed.courses) ? parsed.courses : [],
        questionStats: parsed.questionStats || {},
        mixAttempts: Array.isArray(parsed.mixAttempts) ? parsed.mixAttempts : [],
        inProgressSessions: parsed.inProgressSessions && typeof parsed.inProgressSessions === 'object' ? parsed.inProgressSessions : {},
        settings: {
          ...base.settings,
          ...(parsed.settings || {}),
          apiKeys: { ...base.settings.apiKeys, ...(parsed.settings?.apiKeys || {}) },
          aiModels: { ...base.settings.aiModels, ...(parsed.settings?.aiModels || {}) },
        },
      };
    } catch {
      return fallbackDb();
    }
  },
  saveDb: async (db) => localStorage.setItem('test-db', JSON.stringify(db)),
  getDataPath: async () => 'localStorage (browser preview)',
  getAppVersion: async () => '1.8.0',
  openDataFolder: async () => {},
  openExternal: async (url) => window.open(url, '_blank', 'noopener'),
  setWindowTheme: async () => {},
  setWindowFullScreen: async () => ({ ok: false }),
  signalAppReady: async () => {},
  getFilePath: () => '',
  pickPdfFile: async () => ({ ok: false, cancelled: true }),
  checkFileExists: async () => false,
  renderPdfPage: async () => ({ ok: false, error: 'Electron required' }),
  rescanPdfQuestions: async () => ({ ok: false, error: 'Electron required' }),
  checkForUpdates: async () => ({ ok: false, error: 'Electron required' }),
  downloadUpdate: async () => ({ ok: false, error: 'Electron required' }),
  installUpdate: async () => ({ ok: false }),
  getUpdateInfo: async () => ({ isPortable: false, isPackaged: false, currentVersion: '1.8.0', websiteUrl: 'https://karahan-code.github.io/Test/' }),
  onUpdateStatus: () => () => {},
  onNavCommand: () => () => {},
  onOpenedTestPack: () => () => {},
  consumePendingTestPack: async () => null,
  writeClipboardPng: async () => ({ ok: false, error: 'Electron required' }),
  savePngFile: async ({ defaultName, dataUrl }) => {
    try {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = defaultName || 'test-result.png';
      a.click();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
  },
  listAutoBackups: async () => [],
  createAutoBackup: async () => ({ ok: false, list: [] }),
  readAutoBackup: async () => ({ ok: false }),
  openBackupsFolder: async () => {},
  openPortalBrowser: async () => ({ ok: false, error: 'Electron required' }),
  onPortalPdfCaptured: () => () => {},
  readCapturedPdf: async () => ({ ok: false }),
  saveTestPackFile: async ({ defaultName, content }) => {
    try {
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultName || 'backup.testpack';
      a.click();
      URL.revokeObjectURL(url);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
  },
  openTestPackFile: async () => ({ ok: false, cancelled: true }),
  parsePdf: async () => ({ ok: false, error: 'parse_failed', detail: 'Electron required' }),
  cancelPdfJob: async () => ({ ok: false }),
  onPdfProgress: () => () => {},
  aiEnrich: async () => ({ ok: false, error: 'Electron required' }),
  onAiProgress: () => () => {},
  aiTest: async () => ({ ok: false, error: 'Electron required' }),
  aiListModels: async () => ({ ok: false, error: 'Electron required' }),
};
export const bridgeApi = bridge;

export function AppProvider({ children }) {
  const [db, setDb] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const saveTimer = useRef(null);
  const toastTimer = useRef(null);

  useEffect(() => {
    bridge.loadDb().then((loaded) => {
      if (!loaded.settings.lang) {
        loaded.settings.lang = (navigator.language || 'en').toLowerCase().startsWith('tr') ? 'tr' : 'en';
      }
      setDb(loaded);
      requestAnimationFrame(() => bridge.signalAppReady?.());
    });
  }, []);

  // debounced persistence
  useEffect(() => {
    if (!db) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => bridge.saveDb(db), 250);
    return () => clearTimeout(saveTimer.current);
  }, [db]);

  const settings = db?.settings;
  const themeName = settings?.theme === 'light' ? 'light' : 'dark';
  const lang = settings?.lang === 'tr' ? 'tr' : 'en';
  const c = themes[themeName];
  const t = useMemo(() => makeT(lang), [lang]);

  useEffect(() => {
    if (!db) return;
    document.body.style.backgroundColor = c.hex.bg;
    document.body.style.color = c.hex.text;
    document.documentElement.lang = lang;
    document.documentElement.className = themeName === 'dark' ? 'theme-dark' : 'theme-light';
    bridge.setWindowTheme(themeName);
  }, [db !== null, themeName, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep Web Audio engine synced with sound preferences
  useEffect(() => {
    if (!settings) return;
    soundEngine.configure({
      enabled: settings.soundEnabled !== false,
      volume: typeof settings.soundVolume === 'number' ? settings.soundVolume : 40,
    });
  }, [settings?.soundEnabled, settings?.soundVolume]); // eslint-disable-line react-hooks/exhaustive-deps

  const toast = useCallback((msg, opts = null) => {
    setToastMsg(opts ? { msg, ...opts } : { msg });
    clearTimeout(toastTimer.current);
    const ms = typeof opts?.duration === 'number' ? opts.duration : opts?.actionLabel ? 5500 : 3200;
    toastTimer.current = setTimeout(() => setToastMsg(null), ms);
  }, []);

  const mutate = useCallback((fn) => setDb((prev) => fn(structuredClone(prev))), []);

  const actions = useMemo(
    () => ({
      setSettings: (patch) =>
        mutate((d) => {
          d.settings = { ...d.settings, ...patch };
          return d;
        }),
      setProviderKey: (provider, value) =>
        mutate((d) => {
          if (!d.settings.apiKeys) d.settings.apiKeys = {};
          d.settings.apiKeys[provider] = value;
          return d;
        }),
      setProviderModel: (provider, value) =>
        mutate((d) => {
          if (!d.settings.aiModels) d.settings.aiModels = {};
          d.settings.aiModels[provider] = value;
          return d;
        }),
      clearAllApiKeys: () =>
        mutate((d) => {
          d.settings.apiKeys = { gemini: '', openrouter: '', groq: '', openai: '' };
          return d;
        }),
      addFolder: (name, opts = {}) => {
        const id = uid();
        mutate((d) => {
          d.folders.push({
            id,
            name: name.trim(),
            parentId: opts.parentId || null,
            color: opts.color || DEFAULT_FOLDER_COLOR,
            icon: opts.icon || 'folder',
            iconColor: opts.iconColor || '',
            createdAt: new Date().toISOString(),
          });
          return d;
        });
        return id;
      },
      renameFolder: (id, name) =>
        mutate((d) => {
          const f = d.folders.find((x) => x.id === id);
          if (f) f.name = name.trim();
          return d;
        }),
      setFolderColor: (id, color) =>
        mutate((d) => {
          const f = d.folders.find((x) => x.id === id);
          if (f) f.color = color || DEFAULT_FOLDER_COLOR;
          return d;
        }),
      updateFolderAppearance: (id, { color, icon, iconColor } = {}) =>
        mutate((d) => {
          const f = d.folders.find((x) => x.id === id);
          if (!f) return d;
          if (typeof color === 'string' && color) f.color = color;
          if (typeof icon === 'string' && icon) f.icon = icon;
          if (typeof iconColor === 'string') f.iconColor = iconColor;
          return d;
        }),
      toggleFolderExpanded: (id) =>
        mutate((d) => {
          const cur = Array.isArray(d.settings.expandedFolderIds) ? d.settings.expandedFolderIds : [];
          if (cur.includes(id)) {
            d.settings.expandedFolderIds = cur.filter((x) => x !== id);
          } else {
            d.settings.expandedFolderIds = [...cur, id];
          }
          return d;
        }),
      setExpandedFolderIds: (ids) =>
        mutate((d) => {
          d.settings.expandedFolderIds = [...new Set((ids || []).map(String))];
          return d;
        }),
      moveFolder: (id, targetParentId) =>
        mutate((d) => {
          const dest = targetParentId || null;
          if (!canMoveFolder(d.folders, id, dest)) return d;
          const f = d.folders.find((x) => x.id === id);
          if (f) f.parentId = dest;
          return d;
        }),
      deleteFolder: (id, mode = 'move_up') =>
        mutate((d) => {
          const target = d.folders.find((f) => f.id === id);
          if (!target) return d;
          if (mode === 'delete_all') {
            const doomed = getDescendantFolderIds(d.folders, id);
            d.folders = d.folders.filter((f) => !doomed.has(f.id));
            const doomedTests = d.tests.filter((x) => x.folderId && doomed.has(x.folderId));
            for (const dt of doomedTests) {
              for (const q of dt.questions || []) delete d.questionStats?.[q.id];
              if (d.inProgressSessions) delete d.inProgressSessions[dt.id];
            }
            d.tests = d.tests.filter((x) => !x.folderId || !doomed.has(x.folderId));
            if (Array.isArray(d.courses)) {
              for (const cr of d.courses) {
                if (cr.linkedFolderId && doomed.has(cr.linkedFolderId)) cr.linkedFolderId = null;
              }
            }
          } else {
            const up = target.parentId || null;
            d.folders = d.folders
              .filter((f) => f.id !== id)
              .map((f) => (f.parentId === id ? { ...f, parentId: up } : f));
            d.tests.forEach((x) => {
              if (x.folderId === id) x.folderId = up;
            });
            if (Array.isArray(d.courses)) {
              for (const cr of d.courses) {
                if (cr.linkedFolderId === id) cr.linkedFolderId = null;
              }
            }
          }
          return d;
        }),
      addTest: ({ name, folderId, questions, sourcePdfPath = '', sourceBookletLabel = '', sourceBookletIndex = 0 }) => {
        const id = uid();
        mutate((d) => {
          d.tests.push({
            id,
            name: name.trim() || 'Test',
            folderId: folderId || null,
            sourcePdfPath: sourcePdfPath || '',
            sourceBookletLabel: sourceBookletLabel || '',
            sourceBookletIndex: Number.isInteger(sourceBookletIndex) ? sourceBookletIndex : 0,
            createdAt: new Date().toISOString(),
            questions,
            attempts: [],
          });
          return d;
        });
        return id;
      },
      updateTest: (id, patch) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === id);
          if (x) Object.assign(x, patch);
          return d;
        }),
      moveTest: (id, folderId) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === id);
          if (x) x.folderId = folderId || null;
          return d;
        }),
      moveTests: (ids, folderId) =>
        mutate((d) => {
          const set = new Set(ids || []);
          for (const x of d.tests) {
            if (set.has(x.id)) x.folderId = folderId || null;
          }
          return d;
        }),
      deleteTest: (id) =>
        mutate((d) => {
          const doomed = d.tests.find((tt) => tt.id === id);
          if (doomed && d.questionStats) {
            for (const q of doomed.questions || []) delete d.questionStats[q.id];
          }
          d.tests = d.tests.filter((tt) => tt.id !== id);
          return d;
        }),
      deleteTests: (ids) =>
        mutate((d) => {
          const set = new Set(ids || []);
          for (const doomed of d.tests) {
            if (set.has(doomed.id) && d.questionStats) {
              for (const q of doomed.questions || []) delete d.questionStats[q.id];
            }
          }
          d.tests = d.tests.filter((tt) => !set.has(tt.id));
          return d;
        }),
      updateQuestion: (testId, q) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (x) x.questions = x.questions.map((old) => (old.id === q.id ? q : old));
          return d;
        }),
      updateQuestionNote: (testId, questionId, userNote) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (!x) return d;
          const q = x.questions.find((qq) => qq.id === questionId);
          if (q) q.userNote = String(userNote || '');
          return d;
        }),
      updateQuestionMedia: (testId, questionId, patch) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (!x) return d;
          const q = x.questions.find((qq) => qq.id === questionId);
          if (!q) return d;
          if ('questionImage' in patch) q.questionImage = patch.questionImage || '';
          if ('optionImages' in patch) q.optionImages = { ...(patch.optionImages || {}) };
          return d;
        }),
      /**
       * Applies targeted re-scan repairs ONLY to the specified questions while preserving
       * 100% of untouched questions, hints, explanations, notes, images, bookmarks, stats & history.
       */
      applyRescanRepairs: (testId, repairedList, { sourcePdfPath } = {}) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (!x) return d;
          if (sourcePdfPath) x.sourcePdfPath = sourcePdfPath;
          const byId = new Map((repairedList || []).map((r) => [r.id, r]));
          x.questions = x.questions.map((old) => {
            const rep = byId.get(old.id);
            if (!rep) return old;
            const nextOpts = (rep.options || []).map((o, idx) => ({
              key: LETTERS[idx] || o.key,
              text: String(o.text || '').trim(),
              explanation: old.options[idx]?.explanation || '',
            }));
            return {
              ...old,
              text: String(rep.text || old.text).trim(),
              options: nextOpts.length ? nextOpts : old.options,
              correct: rep.correct && nextOpts.some((o) => o.key === rep.correct) ? rep.correct : old.correct,
              isCancelled: !!rep.isCancelled,
              hasImage: !!rep.hasImage,
              possibleOcrError: !!rep.possibleOcrError,
              sourcePageIndex: Number.isInteger(rep.sourcePageIndex) ? rep.sourcePageIndex : old.sourcePageIndex,
            };
          });
          return d;
        }),
      toggleStar: (testId, questionId) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (!x) return d;
          const q = x.questions.find((qq) => qq.id === questionId);
          if (q) q.starred = !q.starred;
          return d;
        }),
      recordQuestionOutcomes: (outcomes) =>
        mutate((d) => {
          if (!d.questionStats) d.questionStats = {};
          const now = new Date().toISOString();
          for (const { questionId, isCorrect } of outcomes || []) {
            if (!questionId) continue;
            const prev = d.questionStats[questionId] || {
              wrongCount: 0,
              correctCount: 0,
              lastWrongAt: null,
              mastered: false,
            };
            if (isCorrect) {
              prev.correctCount = (prev.correctCount || 0) + 1;
            } else {
              prev.wrongCount = (prev.wrongCount || 0) + 1;
              prev.lastWrongAt = now;
              prev.mastered = false;
            }
            d.questionStats[questionId] = prev;
          }
          return d;
        }),
      markQuestionMastered: (questionId, mastered = true) =>
        mutate((d) => {
          if (!d.questionStats) d.questionStats = {};
          if (d.questionStats[questionId]) {
            d.questionStats[questionId].mastered = !!mastered;
          }
          return d;
        }),
      markQuestionsMastered: (questionIds) =>
        mutate((d) => {
          if (!d.questionStats) d.questionStats = {};
          for (const qid of questionIds || []) {
            if (d.questionStats[qid]) {
              d.questionStats[qid].mastered = true;
            }
          }
          return d;
        }),
      restoreQuestionStats: (snapshot) =>
        mutate((d) => {
          if (!d.questionStats) d.questionStats = {};
          for (const [qid, rec] of Object.entries(snapshot || {})) {
            d.questionStats[qid] = { ...rec };
          }
          return d;
        }),
      mergeEnrichedQuestions: (testId, items, { overwrite = false, allowClear = false } = {}) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (!x) return d;
          const byId = new Map((items || []).map((it) => [String(it.id), it]));
          x.questions = x.questions.map((q) => {
            const it = byId.get(String(q.id));
            if (!it) return q;
            const n = { ...q, options: q.options.map((o) => ({ ...o })) };
            if (overwrite && allowClear) {
              n.hint = String(it.hint || '').trim();
              n.explanation = String(it.explanation || '').trim();
            } else {
              if ((overwrite || !n.hint) && it.hint) n.hint = it.hint;
              if ((overwrite || !n.explanation) && it.explanation) n.explanation = it.explanation;
            }
            if (!n.correct && it.correct && LETTERS.includes(it.correct) && n.options.some((o) => o.key === it.correct)) {
              n.correct = it.correct;
            }
            n.options.forEach((o) => {
              if (overwrite && allowClear && it.options && o.key in it.options) {
                o.explanation = String(it.options[o.key] || '').trim();
              } else if ((overwrite || !o.explanation) && it.options?.[o.key]) {
                o.explanation = String(it.options[o.key]);
              }
            });
            return n;
          });
          return d;
        }),
      addAttempt: (testId, attempt) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (x) x.attempts.push(attempt);
          return d;
        }),
      addMixAttempt: (attempt) =>
        mutate((d) => {
          if (!Array.isArray(d.mixAttempts)) d.mixAttempts = [];
          d.mixAttempts.push(attempt);
          return d;
        }),
      saveInProgressSession: (sessionKey, payload) =>
        mutate((d) => {
          if (!sessionKey) return d;
          if (!d.inProgressSessions || typeof d.inProgressSessions !== 'object') d.inProgressSessions = {};
          d.inProgressSessions[sessionKey] = {
            ...payload,
            updatedAt: new Date().toISOString(),
          };
          return d;
        }),
      clearInProgressSession: (sessionKey) =>
        mutate((d) => {
          if (!sessionKey || !d.inProgressSessions) return d;
          delete d.inProgressSessions[sessionKey];
          return d;
        }),
      removeTestHints: (testId, scope = 'hints_only') =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (!x) return d;
          x.questions = x.questions.map((q) => {
            if (scope === 'all') {
              return {
                ...q,
                hint: '',
                explanation: '',
                options: (q.options || []).map((o) => ({ ...o, explanation: '' })),
              };
            }
            return { ...q, hint: '' };
          });
          return d;
        }),
      restoreTestHints: (testId, snapshot) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (!x || !Array.isArray(snapshot)) return d;
          const byId = new Map(snapshot.map((s) => [s.id, s]));
          x.questions = x.questions.map((q) => {
            const old = byId.get(q.id);
            if (!old) return q;
            return {
              ...q,
              hint: old.hint || '',
              explanation: old.explanation || '',
              options: (q.options || []).map((o, idx) => ({
                ...o,
                explanation: old.options?.[idx]?.explanation || '',
              })),
            };
          });
          return d;
        }),
      addCourse: (courseData, { createFolders = false, ensureSubfolders = false } = {}) => {
        const courseId = uid();
        mutate((d) => {
          if (!Array.isArray(d.courses)) d.courses = [];
          const now = new Date().toISOString();
          const color = courseData.color || DEFAULT_FOLDER_COLOR;
          const icon = courseData.icon || 'graduation-cap';
          let linkedFolderId = courseData.linkedFolderId || null;

          if (createFolders && !linkedFolderId) {
            const rootId = uid();
            d.folders.push({
              id: rootId,
              name: (courseData.name || 'Ders').trim(),
              parentId: null,
              color,
              icon,
              iconColor: '',
              createdAt: now,
            });
            for (const sub of ['Vize', 'Final', 'Yaz Okulu']) {
              d.folders.push({
                id: uid(),
                name: sub,
                parentId: rootId,
                color,
                icon: 'folder',
                iconColor: '',
                createdAt: now,
              });
            }
            linkedFolderId = rootId;
          } else if (linkedFolderId && ensureSubfolders) {
            const existingNames = new Set(
              d.folders
                .filter((f) => f.parentId === linkedFolderId)
                .map((f) => f.name.trim().toLocaleLowerCase('tr-TR'))
            );
            const parent = d.folders.find((f) => f.id === linkedFolderId);
            const subColor = parent?.color || color;
            for (const sub of ['Vize', 'Final', 'Yaz Okulu']) {
              if (!existingNames.has(sub.toLocaleLowerCase('tr-TR'))) {
                d.folders.push({
                  id: uid(),
                  name: sub,
                  parentId: linkedFolderId,
                  color: subColor,
                  icon: 'folder',
                  iconColor: '',
                  createdAt: now,
                });
              }
            }
          }

          d.courses.push({
            id: courseId,
            name: (courseData.name || '').trim() || 'Ders',
            code: (courseData.code || '').trim(),
            termIndex: Number(courseData.termIndex) >= 1 ? Math.round(Number(courseData.termIndex)) : 1,
            termLabel: (courseData.termLabel || courseData.term || `${courseData.termIndex || 1}. Dönem`).trim(),
            credits: Number(courseData.credits) >= 0 ? Number(courseData.credits) : 5,
            status: courseData.status || 'active',
            midterm: courseData.midterm ?? null,
            final: courseData.final ?? null,
            resit: courseData.resit ?? null,
            summerSchool: courseData.summerSchool ?? courseData.summerOrMakeup ?? null,
            summerSchoolFull: !!courseData.summerSchoolFull,
            midtermWeight: Number.isFinite(Number(courseData.midtermWeight)) ? Number(courseData.midtermWeight) : 30,
            finalWeight: Number.isFinite(Number(courseData.finalWeight)) ? Number(courseData.finalWeight) : 70,
            extraComponents: Array.isArray(courseData.extraComponents) ? courseData.extraComponents : [],
            manualLetterGrade: (courseData.manualLetterGrade || '').trim().toUpperCase(),
            isRepeatedFromId: courseData.isRepeatedFromId || null,
            linkedFolderId,
            color,
            icon,
            createdAt: now,
          });
          return d;
        });
        return courseId;
      },
      addCoursesBatch: (items, { createFolders = false } = {}) =>
        mutate((d) => {
          if (!Array.isArray(d.courses)) d.courses = [];
          const now = new Date().toISOString();
          for (const item of items || []) {
            if (!item || !String(item.name || '').trim()) continue;
            const color = item.color || DEFAULT_FOLDER_COLOR;
            const icon = item.icon || 'book-open';
            let linkedFolderId = item.linkedFolderId || null;
            if (createFolders && !linkedFolderId) {
              const rootId = uid();
              d.folders.push({
                id: rootId,
                name: item.name.trim(),
                parentId: null,
                color,
                icon,
                iconColor: '',
                createdAt: now,
              });
              for (const sub of ['Vize', 'Final', 'Yaz Okulu']) {
                d.folders.push({
                  id: uid(),
                  name: sub,
                  parentId: rootId,
                  color,
                  icon: 'folder',
                  iconColor: '',
                  createdAt: now,
                });
              }
              linkedFolderId = rootId;
            }
            const tIdx = Number(item.termIndex) >= 1 ? Math.round(Number(item.termIndex)) : 1;
            d.courses.push({
              id: uid(),
              name: item.name.trim(),
              code: (item.code || '').trim(),
              termIndex: tIdx,
              termLabel: (item.termLabel || item.term || `${tIdx}. Dönem`).trim(),
              credits: Number(item.credits) >= 0 ? Number(item.credits) : 5,
              status: item.status || 'planned',
              midterm: item.midterm ?? null,
              final: item.final ?? null,
              resit: item.resit ?? null,
              summerSchool: item.summerSchool ?? item.summerOrMakeup ?? null,
              summerSchoolFull: !!item.summerSchoolFull,
              midtermWeight: Number.isFinite(Number(item.midtermWeight))
                ? Number(item.midtermWeight)
                : Number.isFinite(Number(d.settings?.defaultMidtermWeight))
                  ? Number(d.settings.defaultMidtermWeight)
                  : 30,
              finalWeight: Number.isFinite(Number(item.finalWeight))
                ? Number(item.finalWeight)
                : Number.isFinite(Number(d.settings?.defaultFinalWeight))
                  ? Number(d.settings.defaultFinalWeight)
                  : 70,
              extraComponents: Array.isArray(item.extraComponents) ? item.extraComponents : [],
              manualLetterGrade: (item.manualLetterGrade || '').trim().toUpperCase(),
              isRepeatedFromId: item.isRepeatedFromId || null,
              linkedFolderId,
              color,
              icon,
              createdAt: now,
            });
          }
          return d;
        }),
      updateCourse: (id, patch) =>
        mutate((d) => {
          if (!Array.isArray(d.courses)) return d;
          const cr = d.courses.find((c) => c.id === id);
          if (cr) Object.assign(cr, patch);
          return d;
        }),
      deleteCourse: (id) =>
        mutate((d) => {
          if (!Array.isArray(d.courses)) return d;
          d.courses = d.courses.filter((c) => c.id !== id);
          return d;
        }),
      importTestPack: (pack, opts = {}) =>
        mutate((d) => applyTestPackToDb(d, pack, opts)),
    }),
    [mutate]
  );

  const activeProvider = settings?.aiProvider || 'gemini';
  const aiConfig = settings
    ? {
        provider: activeProvider,
        apiKey: (settings.apiKeys?.[activeProvider] || '').trim(),
        model: (settings.aiModels?.[activeProvider] || '').trim(),
        baseUrl: (settings.ollamaBaseUrl || 'http://localhost:11434').trim(),
      }
    : null;
  const aiEnabled = !!aiConfig && (aiConfig.provider === 'ollama' ? !!aiConfig.baseUrl : !!aiConfig.apiKey);
  const scoring = {
    maxScore: Number(settings?.maxScore) > 0 ? Number(settings.maxScore) : 100,
    penaltyRule: Number(settings?.penaltyRule) >= 0 ? Number(settings.penaltyRule) : 4,
  };

  if (!db) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#131314] text-[#9AA0A6]" />
    );
  }

  const value = {
    db,
    settings,
    lang,
    themeName,
    c,
    t,
    toast,
    actions,
    aiConfig,
    aiEnabled,
    scoring,
    api: bridge,
    setLang: (l) => actions.setSettings({ lang: l }),
    setTheme: (th) => actions.setSettings({ theme: th }),
    toggleTheme: () => actions.setSettings({ theme: themeName === 'dark' ? 'light' : 'dark' }),
    toggleLang: () => actions.setSettings({ lang: lang === 'tr' ? 'en' : 'tr' }),
    toggleSound: () => actions.setSettings({ soundEnabled: settings?.soundEnabled === false }),
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      {toastMsg && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[100] flex justify-center px-4">
          <div className={`pointer-events-auto flex items-center gap-3 rounded-full px-5 py-2.5 text-sm font-medium shadow-xl ${c.toast}`}>
            <span>{toastMsg.msg}</span>
            {toastMsg.actionLabel && (
              <button
                type="button"
                onClick={() => {
                  const fn = toastMsg.onAction;
                  setToastMsg(null);
                  fn?.();
                }}
                className="rounded-full bg-[#4285F4] px-3 py-1 text-xs font-semibold text-[#FFFFFF] hover:bg-[#5A95F5]"
              >
                {toastMsg.actionLabel}
              </button>
            )}
          </div>
        </div>
      )}
    </AppContext.Provider>
  );
}

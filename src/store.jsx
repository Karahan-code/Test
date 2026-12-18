import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppContext, makeT } from './i18n';
import { themes } from './theme';
import { canMoveFolder, DEFAULT_FOLDER_COLOR, getDescendantFolderIds, LETTERS, uid } from './utils';

const api = typeof window !== 'undefined' ? window.api : undefined;

const fallbackDb = () => ({
  version: 3,
  folders: [],
  tests: [],
  settings: {
    theme: 'dark',
    lang: null,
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
    viewMode: 'cards',
    sortBy: 'name',
    sortDir: 'asc',
    sidebarCollapsed: false,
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
  getAppVersion: async () => '1.3.0',
  openDataFolder: async () => {},
  openExternal: async (url) => window.open(url, '_blank', 'noopener'),
  setWindowTheme: async () => {},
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

  const toast = useCallback((msg, opts = null) => {
    setToastMsg(opts ? { msg, ...opts } : { msg });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), opts?.actionLabel ? 5500 : 3200);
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
            d.tests = d.tests.filter((x) => !x.folderId || !doomed.has(x.folderId));
          } else {
            const up = target.parentId || null;
            d.folders = d.folders
              .filter((f) => f.id !== id)
              .map((f) => (f.parentId === id ? { ...f, parentId: up } : f));
            d.tests.forEach((x) => {
              if (x.folderId === id) x.folderId = up;
            });
          }
          return d;
        }),
      addTest: ({ name, folderId, questions }) => {
        const id = uid();
        mutate((d) => {
          d.tests.push({
            id,
            name: name.trim() || 'Test',
            folderId: folderId || null,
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
      deleteTest: (id) =>
        mutate((d) => {
          d.tests = d.tests.filter((tt) => tt.id !== id);
          return d;
        }),
      updateQuestion: (testId, q) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (x) x.questions = x.questions.map((old) => (old.id === q.id ? q : old));
          return d;
        }),
      mergeEnrichedQuestions: (testId, items, { overwrite = false } = {}) =>
        mutate((d) => {
          const x = d.tests.find((tt) => tt.id === testId);
          if (!x) return d;
          const byId = new Map((items || []).map((it) => [String(it.id), it]));
          x.questions = x.questions.map((q) => {
            const it = byId.get(String(q.id));
            if (!it) return q;
            const n = { ...q, options: q.options.map((o) => ({ ...o })) };
            if ((overwrite || !n.hint) && it.hint) n.hint = it.hint;
            if ((overwrite || !n.explanation) && it.explanation) n.explanation = it.explanation;
            if (!n.correct && it.correct && LETTERS.includes(it.correct) && n.options.some((o) => o.key === it.correct)) {
              n.correct = it.correct;
            }
            n.options.forEach((o) => {
              if ((overwrite || !o.explanation) && it.options?.[o.key]) {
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
      <div className="flex h-screen items-center justify-center bg-[#131314] text-[#9AA0A6]">…</div>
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

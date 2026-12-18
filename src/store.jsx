import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppContext, makeT } from './i18n';
import { themes } from './theme';
import { uid } from './utils';

const api = typeof window !== 'undefined' ? window.api : undefined;

const fallbackDb = () => ({
  version: 2,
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
      openai: 'gpt-4o-mini',
      ollama: '',
    },
    ollamaBaseUrl: 'http://localhost:11434',
    parseMode: 'local',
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
  openDataFolder: async () => {},
  openExternal: async (url) => window.open(url, '_blank', 'noopener'),
  setWindowTheme: async () => {},
  parsePdf: async () => ({ ok: false, error: 'parse_failed', detail: 'Electron required' }),
  aiEnrich: async () => ({ ok: false, error: 'Electron required' }),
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

  const toast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3200);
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
      addFolder: (name) => {
        const id = uid();
        mutate((d) => {
          d.folders.push({ id, name: name.trim() });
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
      deleteFolder: (id) =>
        mutate((d) => {
          d.folders = d.folders.filter((f) => f.id !== id);
          d.tests.forEach((x) => {
            if (x.folderId === id) x.folderId = null;
          });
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
          <div className={`rounded-full px-5 py-2.5 text-sm font-medium shadow-xl ${c.toast}`}>{toastMsg}</div>
        </div>
      )}
    </AppContext.Provider>
  );
}

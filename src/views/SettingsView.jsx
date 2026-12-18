import { useEffect, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, TopControls } from '../components/ui';
import { IconMoon, IconSun, IconEye, IconFolderOpen } from '../components/Icons';

const DEFAULT_MODELS = { gemini: 'gemini-2.5-flash', openai: 'gpt-4o-mini' };

function Section({ title, children, desc }) {
  const { c } = useApp();
  return (
    <section className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
      <h2 className={`text-base font-semibold ${c.text}`}>{title}</h2>
      {desc && <p className={`mt-1 text-sm leading-relaxed ${c.sub}`}>{desc}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function Seg({ options, value, onChange }) {
  const { c } = useApp();
  return (
    <div className={`inline-flex rounded-full border p-1 ${c.border} ${c.bg}`}>
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium ${
            value === o.id ? c.primaryBtn : `${c.sub} ${c.subHover}`
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsPanel() {
  const { c, t, settings, actions, themeName, lang, setTheme, setLang, api, aiEnabled } = useApp();
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState(null);
  const [testing, setTesting] = useState(false);
  const [dataPath, setDataPath] = useState('');
  const inputCls = `w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`;

  useEffect(() => {
    api.getDataPath?.().then((p) => p && setDataPath(p));
  }, [api]);

  const testKey = async () => {
    setTesting(true);
    setStatus(null);
    const res = await api.aiTest({
      provider: settings.aiProvider,
      apiKey: settings.apiKey.trim(),
      model: settings.aiModel,
    });
    setStatus(res.ok ? { ok: true, msg: t('keyOk') } : { ok: false, msg: t('keyBad', { msg: String(res.error).slice(0, 160) }) });
    setTesting(false);
  };

  return (
    <div className="space-y-5">
      <Section title={t('appearance')}>
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <div>
            <div className={`mb-2 text-xs font-medium ${c.sub}`}>{t('theme')}</div>
            <Seg
              value={themeName}
              onChange={setTheme}
              options={[
                { id: 'dark', label: t('themeDark'), icon: <IconMoon size={15} /> },
                { id: 'light', label: t('themeLight'), icon: <IconSun size={15} /> },
              ]}
            />
          </div>
          <div>
            <div className={`mb-2 text-xs font-medium ${c.sub}`}>{t('language')}</div>
            <Seg
              value={lang}
              onChange={setLang}
              options={[
                { id: 'en', label: 'English' },
                { id: 'tr', label: 'Türkçe' },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section title={t('smartAi')} desc={t('smartAiDesc')}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('provider')}</label>
            <select
              value={settings.aiProvider}
              onChange={(e) => actions.setSettings({ aiProvider: e.target.value, aiModel: '' })}
              className={inputCls}
            >
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('modelOpt')}</label>
            <input
              value={settings.aiModel}
              onChange={(e) => actions.setSettings({ aiModel: e.target.value })}
              placeholder={t('defaultModel', { m: DEFAULT_MODELS[settings.aiProvider] })}
              className={inputCls}
            />
          </div>
        </div>
        <div>
          <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('apiKey')}</label>
          <div className="flex gap-2">
            <input
              type={showKey ? 'text' : 'password'}
              value={settings.apiKey}
              onChange={(e) => {
                setStatus(null);
                actions.setSettings({ apiKey: e.target.value });
              }}
              placeholder={settings.aiProvider === 'gemini' ? 'AIza…' : 'sk-…'}
              autoComplete="off"
              spellCheck={false}
              className={inputCls}
            />
            <button
              onClick={() => setShowKey((s) => !s)}
              title={showKey ? t('hide') : t('show')}
              className={`flex-none rounded-xl border px-3 ${c.outlineBtn}`}
            >
              <IconEye size={17} />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Btn kind="outline" onClick={testKey} disabled={!aiEnabled || testing}>
            {testing ? t('loading') : t('testKey')}
          </Btn>
          {status && <span className={`text-sm ${status.ok ? c.correctText : c.wrongText}`}>{status.msg}</span>}
        </div>
        <div>
          <div className={`mb-2 text-xs font-medium ${c.sub}`}>{t('defaultParse')}</div>
          <Seg
            value={settings.parseMode}
            onChange={(v) => actions.setSettings({ parseMode: v })}
            options={[
              { id: 'local', label: t('localMode') },
              { id: 'ai', label: t('aiMode') },
            ]}
          />
        </div>
      </Section>

      {dataPath && (
        <Section title={t('data')} desc={t('dataDesc')}>
          <div className="flex flex-wrap items-center gap-3">
            <code className={`selectable min-w-0 flex-1 truncate rounded-xl border px-3 py-2 text-xs ${c.border} ${c.bg} ${c.sub}`}>
              {dataPath}
            </code>
            {api.isElectron && (
              <Btn kind="outline" onClick={() => api.openDataFolder?.()}>
                <IconFolderOpen size={15} /> {t('openFolder')}
              </Btn>
            )}
          </div>
        </Section>
      )}

      <Section title={t('about')} desc={t('aboutDesc')} />
    </div>
  );
}

export function SettingsView() {
  const { c, t } = useApp();
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between px-8 pb-3 pt-5">
        <h1 className={`text-2xl font-bold tracking-tight ${c.text}`}>{t('settings')}</h1>
        <TopControls />
      </header>
      <div className="flex-1 overflow-y-auto px-8 pb-10">
        <div className="mx-auto max-w-3xl">
          <SettingsPanel />
        </div>
      </div>
    </div>
  );
}

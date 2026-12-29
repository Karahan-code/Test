import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../i18n';
import { PROVIDERS, getProviderMeta } from '../aiProviders';
import { EXAM_PRESETS, getExamPreset } from '../presets';
import { getAvailableVoices, isTtsSupported, TTS_SPEEDS } from '../tts';
import { Btn, ConfirmModal, TopControls } from '../components/ui';
import { NavButtons } from '../components/NavButtons';
import { ModelSelector } from '../components/ModelSelector';
import { playClick, playComplete } from '../sound';
import { formatDateTime, QUIZ_FONT_STEPS, QUIZ_FONT_STYLES } from '../utils';
import {
  IconArrowUpCircle,
  IconCheck,
  IconDownload,
  IconExternalLink,
  IconEye,
  IconFolderOpen,
  IconHistory,
  IconMoon,
  IconRefresh,
  IconShieldCheck,
  IconSun,
  IconTrash,
  IconUpload,
  IconVolume,
  IconVolumeMute,
} from '../components/Icons';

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
          type="button"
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

export function SettingsPanel({
  onExportFullBackup,
  onImportBackup,
  onRestoreAutoBackup,
  updateStatus,
  onCheckUpdates,
  onOpenUpdateWebsite,
} = {}) {
  const { c, t, settings, actions, themeName, lang, setTheme, setLang, api, aiEnabled, toast } = useApp();
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState(null);
  const [testing, setTesting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [liveModels, setLiveModels] = useState({});
  const [dataPath, setDataPath] = useState('');
  const [appVersion, setAppVersion] = useState('1.8.0');
  const [confirmClearKeys, setConfirmClearKeys] = useState(false);
  const [voices, setVoices] = useState(() => getAvailableVoices());
  const [backups, setBackups] = useState([]);
  const [backupBusy, setBackupBusy] = useState(false);

  const soundEnabled = settings.soundEnabled !== false;
  const soundVolume = typeof settings.soundVolume === 'number' ? settings.soundVolume : 40;
  const ttsRate = typeof settings.ttsRate === 'number' ? settings.ttsRate : 1.0;
  const ttsVoice = settings.ttsVoice || '';
  const ttsReadOptions = settings.ttsReadOptions !== false;
  const ttsAutoReadNext = !!settings.ttsAutoReadNext;
  const autoCheckUpdates = settings.autoCheckUpdates !== false;

  const hasAnySavedKey = Object.values(settings.apiKeys || {}).some((k) => !!(k || '').trim());

  const maxScore = Number(settings.maxScore) > 0 ? Number(settings.maxScore) : 100;
  const penaltyRule = Number(settings.penaltyRule) >= 0 ? Number(settings.penaltyRule) : 4;
  const isPresetPenalty = penaltyRule === 4 || penaltyRule === 3 || penaltyRule === 0;
  const [customPenaltyMode, setCustomPenaltyMode] = useState(!isPresetPenalty);
  const activeExamPreset = settings.examPreset || 'custom';

  const providerId = settings.aiProvider || 'gemini';
  const meta = getProviderMeta(providerId);
  const isOllama = providerId === 'ollama';
  const currentKey = settings.apiKeys?.[providerId] || '';
  const currentModel = settings.aiModels?.[providerId] ?? meta.defaultModel ?? '';
  const ollamaUrl = settings.ollamaBaseUrl || 'http://localhost:11434';
  const modelsForProvider = liveModels[providerId] ?? meta.models;

  const inputCls = `w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`;

  const loadBackups = useCallback(async () => {
    if (!api.listAutoBackups) return;
    try {
      const r = await api.listAutoBackups();
      if (Array.isArray(r)) setBackups(r);
      else if (r?.ok && Array.isArray(r.backups)) setBackups(r.backups);
    } catch {
      /* ignore */
    }
  }, [api]);

  useEffect(() => {
    api.getDataPath?.().then((p) => p && setDataPath(p));
    api.getAppVersion?.().then((v) => v && setAppVersion(v));
    loadBackups();
  }, [api, loadBackups]);

  const handleCreateAutoBackup = async () => {
    if (!api.createAutoBackup) return;
    setBackupBusy(true);
    try {
      const r = await api.createAutoBackup();
      if (r?.ok) {
        playComplete();
        toast(t('autoBackupCreatedToast'));
        if (Array.isArray(r.list)) setBackups(r.list);
        else await loadBackups();
      }
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreSnapshot = async (name) => {
    if (!api.readAutoBackup || !onRestoreAutoBackup) return;
    const r = await api.readAutoBackup(name);
    if (r?.ok && r.content) {
      onRestoreAutoBackup(r.content, name);
    } else {
      toast(t('packInvalidToast'));
    }
  };

  // Populate OS speech voices asynchronously (Chromium fires voiceschanged)
  useEffect(() => {
    if (!isTtsSupported()) return;
    const sync = () => setVoices(getAvailableVoices());
    sync();
    window.speechSynthesis.addEventListener?.('voiceschanged', sync);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', sync);
  }, []);

  const refreshModels = useCallback(
    async ({ silent = false } = {}) => {
      setRefreshing(true);
      try {
        const res = await api.aiListModels({
          provider: providerId,
          apiKey: currentKey.trim(),
          baseUrl: ollamaUrl.trim(),
        });
        if (res?.ok && Array.isArray(res.models)) {
          setLiveModels((prev) => ({ ...prev, [providerId]: res.models }));
          if (providerId === 'ollama' && !currentModel && res.models.length > 0) {
            actions.setProviderModel('ollama', res.models[0].id);
          }
          if (!silent) toast(t('modelsRefreshed', { n: res.models.length }));
        } else if (!silent && res?.error) {
          toast(t('modelsRefreshErr', { msg: String(res.error).slice(0, 120) }));
        }
      } catch (err) {
        if (!silent) toast(t('modelsRefreshErr', { msg: String(err.message || err).slice(0, 120) }));
      }
      setRefreshing(false);
    },
    [api, providerId, currentKey, ollamaUrl, currentModel, actions, toast, t]
  );

  useEffect(() => {
    if (providerId === 'ollama' && !liveModels.ollama) {
      refreshModels({ silent: true });
    }
  }, [providerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleProviderChange = (nextProv) => {
    setStatus(null);
    setShowKey(false);
    actions.setSettings({ aiProvider: nextProv });
  };

  const applyExamPreset = (id) => {
    playClick();
    const p = getExamPreset(id);
    const patch = { examPreset: p.id };
    if (p.maxScore) patch.maxScore = p.maxScore;
    if (p.penaltyRule !== null) {
      patch.penaltyRule = p.penaltyRule;
      setCustomPenaltyMode(false);
    }
    actions.setSettings(patch);
  };

  const testConnection = async () => {
    setTesting(true);
    setStatus(null);
    const res = await api.aiTest({
      provider: providerId,
      apiKey: currentKey.trim(),
      model: currentModel.trim(),
      baseUrl: ollamaUrl.trim(),
    });
    if (res?.ok) {
      if (isOllama) {
        if (Array.isArray(res.models)) {
          setLiveModels((prev) => ({ ...prev, ollama: res.models }));
          if (!currentModel && res.models.length > 0) {
            actions.setProviderModel('ollama', res.models[0].id);
          }
        }
        const n = res.count ?? res.models?.length ?? 0;
        setStatus({ ok: true, msg: n > 0 ? t('ollamaOk', { n }) : t('ollamaNoModels') });
      } else {
        setStatus({ ok: true, msg: t('keyOk') });
      }
    } else {
      setStatus({ ok: false, msg: t('keyBad', { msg: String(res?.error || 'Error').slice(0, 160) }) });
    }
    setTesting(false);
  };

  const selectedModelMeta = modelsForProvider.find((m) => m.id === currentModel);
  const isSelectedPdf = selectedModelMeta ? selectedModelMeta.capability === 'pdf' : providerId === 'gemini';

  const isCheckingUpdates = updateStatus?.state === 'checking';
  const lastChecked = updateStatus?.checkedAt || settings.lastUpdateCheck;
  const quizFontSize = settings.quizFontSize || 'md';

  return (
    <div className="space-y-5">
      <Section title={t('appearance')}>
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <div>
            <div className={`mb-2 text-xs font-medium ${c.sub}`}>{t('theme')}</div>
            <Seg
              value={themeName}
              onChange={(v) => {
                playClick();
                setTheme(v);
              }}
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
              onChange={(v) => {
                playClick();
                setLang(v);
              }}
              options={[
                { id: 'en', label: 'English' },
                { id: 'tr', label: 'Türkçe' },
              ]}
            />
          </div>
        </div>

        {/* Question Font Size (A- / A+) */}
        <div className={`border-t pt-4 ${c.border}`}>
          <div className={`mb-2 text-xs font-medium ${c.sub}`}>{t('quizFontSizeLabel')}</div>
          <div className="flex flex-wrap items-center gap-2">
            <Seg
              value={quizFontSize}
              onChange={(v) => {
                playClick();
                actions.setSettings({ quizFontSize: v });
              }}
              options={QUIZ_FONT_STEPS.map((step) => ({
                id: step,
                label: `${t(`fontSize_${step}`)} (${QUIZ_FONT_STYLES[step].label})`,
              }))}
            />
          </div>
        </div>

        <div className={`border-t pt-4 ${c.border}`}>
          <button
            type="button"
            onClick={() => {
              playClick();
              actions.setSettings({ showGoalStrip: settings.showGoalStrip === false });
            }}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
              settings.showGoalStrip !== false ? c.selectedBox : `${c.border} ${c.bg}`
            } ${c.text}`}
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded border ${
                settings.showGoalStrip !== false ? `${c.primaryBg} border-transparent text-[#FFFFFF]` : c.border
              }`}
            >
              {settings.showGoalStrip !== false && <IconCheck size={11} />}
            </span>
            {t('showGoalStripSetting')}
          </button>
        </div>
      </Section>

      {/* Audio & Speech (Sound Effects + Offline TTS) */}
      <Section title={t('audioSpeechSection')} desc={t('audioSpeechDesc')}>
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <div>
            <div className={`mb-2 text-xs font-medium ${c.sub}`}>{t('soundEffects')}</div>
            <Seg
              value={soundEnabled ? 'on' : 'off'}
              onChange={(v) => {
                actions.setSettings({ soundEnabled: v === 'on' });
                if (v === 'on') setTimeout(() => playClick(), 25);
              }}
              options={[
                { id: 'on', label: t('soundOn'), icon: <IconVolume size={15} /> },
                { id: 'off', label: t('soundOff'), icon: <IconVolumeMute size={15} /> },
              ]}
            />
          </div>
          <div className="min-w-[200px] flex-1 max-w-xs">
            <div className="mb-2 flex items-center justify-between text-xs font-medium">
              <span className={c.sub}>{t('soundVolume')}</span>
              <span className={`tabular-nums font-semibold ${c.text}`}>{soundVolume}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              disabled={!soundEnabled}
              value={soundVolume}
              onChange={(e) => actions.setSettings({ soundVolume: Number(e.target.value) })}
              onMouseUp={() => playClick()}
              className="h-2 w-full cursor-pointer accent-[#4285F4] disabled:opacity-40"
            />
          </div>
        </div>

        <div className={`grid gap-4 border-t pt-4 md:grid-cols-2 ${c.border}`}>
          <div>
            <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('ttsVoiceLabel')}</label>
            <select
              value={ttsVoice}
              onChange={(e) => actions.setSettings({ ttsVoice: e.target.value })}
              className={inputCls}
            >
              <option value="">{t('ttsVoiceAuto')}</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>
              {t('ttsDefaultSpeedLabel')}: <b className={c.text}>{ttsRate}x</b>
            </label>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {TTS_SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    playClick();
                    actions.setSettings({ ttsRate: sp });
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${
                    Math.abs(ttsRate - sp) < 0.03 ? c.primaryBtn : c.outlineBtn
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          {[
            { label: t('ttsReadOptionsLabel'), on: ttsReadOptions, toggle: () => actions.setSettings({ ttsReadOptions: !ttsReadOptions }) },
            { label: t('ttsAutoReadNextLabel'), on: ttsAutoReadNext, toggle: () => actions.setSettings({ ttsAutoReadNext: !ttsAutoReadNext }) },
          ].map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                playClick();
                item.toggle();
              }}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
                item.on ? c.selectedBox : `${c.border} ${c.bg}`
              } ${c.text}`}
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded border ${
                  item.on ? `${c.primaryBg} ${c.primaryBorder} text-[#FFFFFF]` : `${c.border} ${c.card}`
                }`}
              >
                {item.on && <IconCheck size={11} />}
              </span>
              {item.label}
            </button>
          ))}
        </div>
      </Section>

      <Section title={t('smartAi')} desc={t('smartAiDesc')}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('provider')}</label>
            <select
              value={providerId}
              onChange={(e) => handleProviderChange(e.target.value)}
              className={inputCls}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name || (lang === 'tr' ? p.nameTr : p.nameEn)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('modelLabel')}</label>
            <ModelSelector
              providerId={providerId}
              models={modelsForProvider}
              value={currentModel}
              onChange={(m) => {
                setStatus(null);
                actions.setProviderModel(providerId, m);
              }}
              onRefresh={() => refreshModels({ silent: false })}
              refreshing={refreshing}
            />
          </div>
        </div>

        <p className={`-mt-1 text-xs ${c.sub}`}>
          {isSelectedPdf ? t('providerPdfNote') : t('providerTextNote')}
          {providerId === 'gemini' ? ` ${t('geminiFreeNote')}` : ''}
        </p>

        {isOllama ? (
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('baseUrl')}</label>
            <input
              value={ollamaUrl}
              onChange={(e) => {
                setStatus(null);
                actions.setSettings({ ollamaBaseUrl: e.target.value });
              }}
              placeholder="http://localhost:11434"
              autoComplete="off"
              spellCheck={false}
              className={inputCls}
            />
            <p className={`mt-1.5 text-xs ${c.sub}`}>{t('ollamaHint')}</p>
          </div>
        ) : (
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('apiKey')}</label>
            <div className="flex gap-2">
              <input
                type={showKey ? 'text' : 'password'}
                value={currentKey}
                onChange={(e) => {
                  setStatus(null);
                  actions.setProviderKey(providerId, e.target.value);
                }}
                placeholder={meta.keyPlaceholder || '…'}
                autoComplete="off"
                spellCheck={false}
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                title={showKey ? t('hide') : t('show')}
                className={`flex-none rounded-xl border px-3 ${c.outlineBtn}`}
              >
                <IconEye size={17} />
              </button>
            </div>
            {meta.keyUrl && (
              <button
                type="button"
                onClick={() => api.openExternal?.(meta.keyUrl)}
                className={`mt-1.5 inline-flex items-center gap-1 text-xs font-medium hover:underline ${c.primaryText}`}
              >
                {meta.hasFreeTier ? t('getFreeKey') : t('getPaidKey')}
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Btn kind="outline" onClick={testConnection} disabled={!aiEnabled || testing}>
            {testing ? t('loading') : isOllama ? t('testConnection') : t('testKey')}
          </Btn>
          {hasAnySavedKey && (
            <Btn kind="ghost" onClick={() => setConfirmClearKeys(true)} className={c.dangerText}>
              <IconTrash size={14} /> {t('clearAllKeys')}
            </Btn>
          )}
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

      {/* Scoring, Penalty & Exam Presets */}
      <Section title={t('about')} desc={t('aboutDesc')}>
        <div>
          <label className={`mb-2 block text-xs font-medium ${c.sub}`}>{t('examPresetsLabel')}</label>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {EXAM_PRESETS.map((p) => {
              const active = activeExamPreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyExamPreset(p.id)}
                  className={`rounded-xl border-2 px-3 py-2.5 text-left transition-colors ${
                    active ? c.selectedBox : `${c.border} ${c.bg}`
                  }`}
                >
                  <div className={`text-sm font-bold ${active ? c.primaryText : c.text}`}>
                    {lang === 'tr' ? p.nameTr : p.nameEn}
                  </div>
                  <div className={`mt-0.5 text-[11px] leading-snug ${c.sub}`}>
                    {lang === 'tr' ? p.descTr : p.descEn}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('maxScoreLabel')}</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                max="10000"
                value={maxScore}
                onChange={(e) => {
                  const v = Math.max(1, Math.min(10000, Number(e.target.value) || 100));
                  actions.setSettings({ maxScore: v, examPreset: 'custom' });
                }}
                className={`w-28 rounded-xl border px-3.5 py-2 text-sm font-semibold tabular-nums outline-none ${c.input}`}
              />
              <div className="flex flex-wrap gap-1.5">
                {[100, 120, 500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => actions.setSettings({ maxScore: preset, examPreset: 'custom' })}
                    className={`rounded-full border px-3 py-1 text-xs font-medium ${
                      maxScore === preset ? c.primaryBtn : c.outlineBtn
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('penaltyRuleLabel')}</label>
            <select
              value={customPenaltyMode ? 'custom' : String(penaltyRule)}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'custom') {
                  setCustomPenaltyMode(true);
                  if (penaltyRule === 0) actions.setSettings({ penaltyRule: 5, examPreset: 'custom' });
                } else {
                  setCustomPenaltyMode(false);
                  actions.setSettings({ penaltyRule: Number(v), examPreset: 'custom' });
                }
              }}
              className={inputCls}
            >
              <option value="4">{t('penalty4')}</option>
              <option value="3">{t('penalty3')}</option>
              <option value="0">{t('penalty0')}</option>
              <option value="custom">{t('penaltyCustom')}</option>
            </select>

            {customPenaltyMode && (
              <div className="mt-2.5 flex items-center gap-2.5">
                <label className={`text-xs ${c.sub}`}>{t('penaltyCustomN')}:</label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  step="0.5"
                  value={penaltyRule || 4}
                  onChange={(e) => {
                    const n = Math.max(0.5, Math.min(50, Number(e.target.value) || 4));
                    actions.setSettings({ penaltyRule: n, examPreset: 'custom' });
                  }}
                  className={`w-24 rounded-xl border px-3 py-1.5 text-sm font-semibold tabular-nums outline-none ${c.input}`}
                />
              </div>
            )}
          </div>
        </div>

        <div className={`rounded-xl border px-3.5 py-2.5 text-xs ${c.border} ${c.bg} ${c.sub}`}>
          <b className={c.text}>{t('formulaPreview')}: </b>
          {penaltyRule > 0
            ? t('formulaNotePenalty', { n: penaltyRule, max: maxScore })
            : t('formulaNoteNoPenalty', { max: maxScore })}
        </div>

        {/* Target / Passing Score setting (synced with Statistics chart reference line) */}
        <div className={`flex flex-wrap items-center justify-between gap-3 border-t pt-4 ${c.border}`}>
          <div>
            <div className={`text-xs font-medium ${c.text}`}>{t('targetScoreLabel')}</div>
            <div className={`text-xs ${c.sub}`}>{t('targetScoreDesc')}</div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              max={maxScore}
              value={settings.targetScore ?? 50}
              onChange={(e) => {
                const n = Math.max(1, Math.min(maxScore, Math.round(Number(e.target.value) || 50)));
                actions.setSettings({ targetScore: n });
              }}
              className={`w-24 rounded-xl border px-3 py-1.5 text-sm font-semibold tabular-nums outline-none ${c.input}`}
            />
            <span className={`text-xs ${c.sub}`}>/ {maxScore}</span>
          </div>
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

          {(onExportFullBackup || onImportBackup) && (
            <div className={`space-y-2 border-t pt-4 ${c.border}`}>
              <div className="flex flex-wrap items-center gap-2.5">
                {onExportFullBackup && (
                  <Btn kind="outline" onClick={onExportFullBackup}>
                    <IconDownload size={15} /> {t('exportFullBackup')}
                  </Btn>
                )}
                {onImportBackup && (
                  <Btn kind="outline" onClick={onImportBackup}>
                    <IconUpload size={15} /> {t('importBackupBtn')}
                  </Btn>
                )}
              </div>
              <p className={`text-xs ${c.sub}`}>{t('packZeroKeysNote')}</p>
            </div>
          )}

          {/* Rotating Local Auto-Backups (max 5 snapshots, zero API keys) */}
          {api.isElectron && (
            <div className={`space-y-3 border-t pt-4 ${c.border}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className={`flex items-center gap-1.5 text-sm font-semibold ${c.text}`}>
                    <IconShieldCheck size={15} className={c.correctText} /> {t('autoBackupsTitle')}
                  </div>
                  <p className={`mt-0.5 text-xs ${c.sub}`}>{t('autoBackupsDesc')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Btn kind="outline" className="!px-3 !py-1.5 text-xs" disabled={backupBusy} onClick={handleCreateAutoBackup}>
                    <IconHistory size={13} /> {t('backupNowBtn')}
                  </Btn>
                  <Btn kind="outline" className="!px-3 !py-1.5 text-xs" onClick={() => api.openBackupsFolder?.()}>
                    <IconFolderOpen size={13} /> {t('openBackupsFolderBtn')}
                  </Btn>
                </div>
              </div>

              {backups.length === 0 ? (
                <p className={`text-xs ${c.sub}`}>{t('autoBackupsEmpty')}</p>
              ) : (
                <div className={`divide-y overflow-hidden rounded-xl border ${c.border} ${c.bg} ${c.divide}`}>
                  {backups.map((bk) => (
                    <div key={bk.fileName} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-semibold ${c.text}`}>{formatDateTime(bk.date, lang)}</span>
                          <span className={`tabular-nums ${c.sub}`}>
                            {Math.max(1, Math.round((bk.size || 0) / 1024))} KB
                          </span>
                        </div>
                        <div className={`mt-0.5 ${c.sub}`}>
                          {t('autoBackupCounts', {
                            folders: bk.folderCount || 0,
                            tests: bk.testCount || 0,
                            courses: bk.courseCount || 0,
                          })}
                        </div>
                      </div>
                      {onRestoreAutoBackup && (
                        <Btn kind="outline" className="!px-3 !py-1 text-xs" onClick={() => handleRestoreSnapshot(bk.fileName)}>
                          {t('restoreSnapshotBtn')}
                        </Btn>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Section>
      )}

      {/* Updates Card (Website Redirect + GitHub Releases check) */}
      <Section title={t('updatesSection')} desc={t('updatesDesc')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2">
              <span className={c.sub}>{t('currentVersionLabel')}:</span>
              <span className={`rounded-full border px-2.5 py-0.5 font-semibold ${c.badgePdf}`}>v{appVersion}</span>
              {updateStatus?.isPortable && (
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${c.badgeText}`}>
                  Portable
                </span>
              )}
            </div>
            <div className={c.sub}>
              {t('lastCheckedLabel')}: {lastChecked ? formatDateTime(lastChecked, lang) : t('neverChecked')}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onCheckUpdates && (
              <Btn kind="outline" disabled={isCheckingUpdates} onClick={onCheckUpdates}>
                <IconRefresh size={14} className={isCheckingUpdates ? 'spin' : ''} />
                {isCheckingUpdates ? t('checkingUpdates') : t('checkUpdatesBtn')}
              </Btn>
            )}
            {updateStatus?.state === 'available' && (
              <Btn onClick={() => onOpenUpdateWebsite?.()}>
                <IconExternalLink size={14} /> {t('downloadFromWebsite')}
              </Btn>
            )}
          </div>
        </div>

        {/* Auto-check on startup toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              playClick();
              actions.setSettings({ autoCheckUpdates: !autoCheckUpdates });
            }}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
              autoCheckUpdates ? c.selectedBox : `${c.border} ${c.bg}`
            } ${c.text}`}
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded border ${
                autoCheckUpdates ? `${c.primaryBg} ${c.primaryBorder} text-[#FFFFFF]` : `${c.border} ${c.card}`
              }`}
            >
              {autoCheckUpdates && <IconCheck size={11} />}
            </span>
            {t('autoCheckUpdatesLabel')}
          </button>

          <button
            type="button"
            onClick={() => api.openExternal?.(updateStatus?.releaseUrl || 'https://github.com/Karahan-code/Test/releases')}
            className={`inline-flex items-center gap-1 text-xs font-medium hover:underline ${c.sub}`}
          >
            <IconExternalLink size={12} /> {t('githubReleasesLink')}
          </button>
        </div>

        {updateStatus?.state === 'not-available' && (
          <div className={`text-xs font-medium ${c.correctText}`}>{t('upToDateMsg', { v: appVersion })}</div>
        )}
        {updateStatus?.state === 'available' && (
          <div className={`text-xs font-semibold ${c.primaryText}`}>
            {t('updateAvailableTitle', { v: updateStatus.version })}
          </div>
        )}
        {updateStatus?.state === 'error' && updateStatus.error && (
          <div className={`text-xs ${c.wrongText}`}>{updateStatus.error}</div>
        )}

        {updateStatus?.releaseNotes && (
          <div className={`rounded-xl border p-3.5 text-xs ${c.border} ${c.bg}`}>
            <div className={`mb-1.5 font-semibold ${c.text}`}>{t('releaseNotesLabel')}</div>
            <div className={`max-h-40 overflow-y-auto whitespace-pre-line leading-relaxed ${c.sub}`}>
              {updateStatus.releaseNotes}
            </div>
          </div>
        )}
      </Section>

      {confirmClearKeys && (
        <ConfirmModal
          title={t('clearAllKeys')}
          message={t('clearAllKeysConfirm')}
          confirmLabel={t('clearAllKeys')}
          onClose={() => setConfirmClearKeys(false)}
          onConfirm={() => {
            actions.clearAllApiKeys();
            setStatus(null);
            toast(t('keysCleared'));
          }}
        />
      )}
    </div>
  );
}

export function SettingsView(props) {
  const { c, t } = useApp();
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between px-8 pb-3 pt-5">
        <div className="flex items-center gap-3">
          <NavButtons nav={props.nav} />
          <h1 className={`text-2xl font-bold tracking-tight ${c.text}`}>{t('settings')}</h1>
        </div>
        <TopControls />
      </header>
      <div className="flex-1 overflow-y-auto px-8 pb-10">
        <div className="mx-auto max-w-3xl">
          <SettingsPanel {...props} />
        </div>
      </div>
    </div>
  );
}

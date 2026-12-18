import { useEffect, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, TopControls } from '../components/ui';
import { QuestionsEditor } from '../components/QuestionEditor';
import { IconUpload, IconSparkles, IconArrowLeft, IconRefresh } from '../components/Icons';
import { cleanQuestion, isQuestionValid, uid } from '../utils';

function hydrateQuestions(list) {
  return (list || []).map((q) => ({
    id: uid(),
    text: q.text || '',
    options: (q.options || []).map((o) => ({
      key: o.key,
      text: o.text || '',
      explanation: o.explanation || '',
    })),
    correct: q.correct || null,
    hint: q.hint || '',
    explanation: q.explanation || '',
    hasImage: !!q.hasImage,
  }));
}

export function ImportView({ initialFile, defaultFolderId, onDone, onCancel, goSettings }) {
  const { db, c, t, api, aiConfig, aiEnabled, settings, actions, toast } = useApp();
  const [phase, setPhase] = useState(initialFile ? 'parsing' : 'idle');
  const [mode, setMode] = useState(settings.parseMode === 'ai' && aiEnabled ? 'ai' : 'local');
  const [error, setError] = useState('');
  const [baseTitle, setBaseTitle] = useState('');
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [folderId, setFolderId] = useState(defaultFolderId || '');
  const [booklets, setBooklets] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [notice, setNotice] = useState('');
  const [hover, setHover] = useState(false);
  const fileRef = useRef(null);
  const lastFile = useRef(null);
  const started = useRef(false);

  const activeBooklet = booklets[activeIdx] || { label: '', questions: [], warnings: [], hasKey: false };
  const questions = activeBooklet.questions || [];
  const warnings = activeBooklet.warnings || [];

  const setQuestions = (nextQs) => {
    setBooklets((prev) =>
      prev.map((b, i) => (i === activeIdx ? { ...b, questions: typeof nextQs === 'function' ? nextQs(b.questions) : nextQs } : b))
    );
  };

  const run = async (file, m) => {
    lastFile.current = file;
    setPhase('parsing');
    setError('');
    setNotice('');
    try {
      const data = await file.arrayBuffer();
      const res = await api.parsePdf({ data, fileName: file.name, mode: m, ai: m === 'ai' ? aiConfig : null });
      if (!res.ok) {
        setError(res.error === 'empty_pdf' ? t('errEmptyPdf') : `${t('errParse')} ${res.detail || ''}`);
        setPhase('idle');
        return;
      }

      const rawBooklets =
        Array.isArray(res.booklets) && res.booklets.length
          ? res.booklets
          : [{ label: '', questions: res.questions || [], warnings: res.warnings || [], hasKey: !!res.hasKey }];

      const hydrated = rawBooklets.map((b) => ({
        label: b.label || '',
        code: b.code || null,
        questions: hydrateQuestions(b.questions),
        warnings: b.warnings || [],
        hasKey: !!b.hasKey,
      }));

      const title = res.title || file.name.replace(/\.pdf$/i, '') || 'Test';
      setBaseTitle(title);
      setBooklets(hydrated);
      setActiveIdx(0);
      setNameEdited(false);
      setName(hydrated.length > 1 && hydrated[0].label ? `${title} - ${hydrated[0].label}` : title);

      if (res.aiError) setNotice(t('aiFallback', { msg: String(res.aiError).slice(0, 140) }));
      setPhase('preview');
    } catch (err) {
      setError(`${t('errParse')} ${err.message || ''}`);
      setPhase('idle');
    }
  };

  useEffect(() => {
    if (initialFile && !started.current) {
      started.current = true;
      run(initialFile, mode);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (file) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setError(t('onlyPdf'));
      return;
    }
    setName('');
    setNameEdited(false);
    run(file, mode);
  };

  const selectBooklet = (idx) => {
    setActiveIdx(idx);
    if (!nameEdited && booklets.length > 1 && booklets[idx]?.label) {
      setName(`${baseTitle} - ${booklets[idx].label}`);
    }
  };

  const warnText = (w) => {
    if (w === 'no_questions') return t('warnNoQuestions');
    if (w.code === 'no_options') return t('warnNoOptions', { n: w.n });
    if (w.code === 'no_key') return t('warnNoKey', { n: w.n });
    if (w.code === 'missing_correct') return t('warnMissingCorrect', { n: w.n });
    if (w.code === 'has_images') return t('warnHasImages', { n: w.n });
    return '';
  };

  const save = () => {
    const cleaned = questions.map(cleanQuestion).filter((q) => q.text && q.options.length >= 2);
    if (!cleaned.some(isQuestionValid)) {
      toast(t('needAtLeast'));
      return;
    }
    const id = actions.addTest({ name: name || 'Test', folderId: folderId || null, questions: cleaned });
    onDone(id, folderId || null);
  };

  const saveAll = () => {
    let lastId = null;
    for (let i = 0; i < booklets.length; i++) {
      const b = booklets[i];
      const cleaned = b.questions.map(cleanQuestion).filter((q) => q.text && q.options.length >= 2);
      if (!cleaned.some(isQuestionValid)) continue;
      const testName =
        i === activeIdx && nameEdited && name.trim()
          ? name.trim()
          : b.label
            ? `${baseTitle || 'Test'} - ${b.label}`
            : `${baseTitle || 'Test'} (${i + 1})`;
      lastId = actions.addTest({ name: testName, folderId: folderId || null, questions: cleaned });
    }
    if (!lastId) {
      toast(t('needAtLeast'));
      return;
    }
    onDone(lastId, folderId || null);
  };

  const header = (
    <header className="flex items-center justify-between px-8 pb-3 pt-5">
      <div className="flex items-center gap-3">
        <button onClick={onCancel} className={`rounded-full p-2 ${c.ghostBtn}`} title={t('back')}>
          <IconArrowLeft size={18} />
        </button>
        <h1 className={`text-2xl font-bold tracking-tight ${c.text}`}>{t('importTitle')}</h1>
      </div>
      <TopControls />
    </header>
  );

  if (phase === 'parsing') {
    return (
      <div className="flex h-full flex-col">
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <div className={`h-10 w-10 rounded-full border-4 spin ${c.border} ${c.spinnerTop}`} />
          <p className={`text-sm ${c.sub}`}>{mode === 'ai' ? t('parsingAi') : t('parsing')}</p>
        </div>
      </div>
    );
  }

  if (phase === 'idle') {
    return (
      <div className="flex h-full flex-col">
        {header}
        <div className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-8 pb-10 pt-4">
          <div className={`mb-2 text-sm font-medium ${c.text}`}>{t('parseModeLabel')}</div>
          <div className="mb-5 grid grid-cols-2 gap-3">
            {[
              { id: 'local', label: t('localMode'), icon: <IconUpload size={16} /> },
              { id: 'ai', label: t('aiMode'), icon: <IconSparkles size={16} />, disabled: !aiEnabled },
            ].map((m) => (
              <button
                key={m.id}
                disabled={m.disabled}
                onClick={() => setMode(m.id)}
                className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-sm font-medium disabled:opacity-40 ${
                  mode === m.id ? `${c.selectedBox} ${c.text}` : `${c.border} ${c.card} ${c.sub}`
                }`}
              >
                {m.icon} {m.label}
              </button>
            ))}
          </div>
          {!aiEnabled && (
            <p className={`mb-5 -mt-2 text-xs ${c.sub}`}>
              {t('aiNeedsKey')}{' '}
              <button onClick={goSettings} className={`underline ${c.primaryText}`}>
                {t('settings')}
              </button>
            </p>
          )}
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setHover(true);
            }}
            onDragLeave={() => setHover(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setHover(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
              hover ? c.dropActive : `${c.border} ${c.card} ${c.cardHover}`
            }`}
          >
            <div className={`flex h-14 w-14 items-center justify-center rounded-2xl ${c.cardAlt} ${c.primaryText}`}>
              <IconUpload size={26} />
            </div>
            <div className={`text-base font-semibold ${c.text}`}>{hover ? t('dropActive') : t('dropPdf')}</div>
            <div className={`text-sm ${c.sub}`}>{t('dropPdfSub')}</div>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
          {error && <div className={`mt-4 rounded-xl border px-4 py-3 text-sm ${c.wrongBox} ${c.wrongText}`}>{error}</div>}
        </div>
      </div>
    );
  }

  // preview
  const parsedWarnings = warnings.map(warnText).filter(Boolean);
  return (
    <div className="flex h-full flex-col">
      {header}
      <div className="flex-1 overflow-y-auto px-8 pb-6">
        <div className="mx-auto max-w-3xl space-y-4">
          <p className={`text-sm ${c.sub}`}>
            {t('previewTitle')} · <span className={c.text}>{t('parsedCount', { n: questions.length })}</span>
          </p>

          {booklets.length > 1 && (
            <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${c.hintBox}`}>
              <div>
                <div className={`text-sm font-semibold ${c.hintText}`}>{t('bookletFound', { n: booklets.length })}</div>
                <div className={`text-xs ${c.sub}`}>{t('bookletSelect')}</div>
              </div>
              <select
                value={activeIdx}
                onChange={(e) => selectBooklet(Number(e.target.value))}
                className={`rounded-xl border px-3.5 py-2 text-sm font-medium outline-none ${c.input}`}
              >
                {booklets.map((b, i) => (
                  <option key={i} value={i}>
                    {b.label} ({t('questionsCount', { n: b.questions.length })})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('testName')}</label>
              <input
                value={name}
                onChange={(e) => {
                  setNameEdited(true);
                  setName(e.target.value);
                }}
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`}
              />
            </div>
            <div>
              <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('saveToFolder')}</label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`}
              >
                <option value="">{t('noFolder')}</option>
                {db.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {[...parsedWarnings, notice].filter(Boolean).map((w, i) => (
            <div key={i} className={`rounded-xl border px-4 py-2.5 text-sm ${c.warnBox}`}>
              {w}
            </div>
          ))}

          {aiEnabled && lastFile.current && mode !== 'ai' && (
            <Btn
              kind="outline"
              onClick={() => {
                setMode('ai');
                run(lastFile.current, 'ai');
              }}
            >
              <IconRefresh size={15} /> {t('reparseWithAi')}
            </Btn>
          )}

          <QuestionsEditor questions={questions} setQuestions={setQuestions} />
        </div>
      </div>
      <div className={`flex flex-wrap justify-end gap-3 border-t px-8 py-4 ${c.border} ${c.bg}`}>
        <Btn kind="outline" onClick={onCancel}>
          {t('discard')}
        </Btn>
        {booklets.length > 1 && (
          <Btn kind="outline" onClick={saveAll}>
            {t('saveAllBooklets', { n: booklets.length })}
          </Btn>
        )}
        <Btn onClick={save}>{t('saveTest')}</Btn>
      </div>
    </div>
  );
}

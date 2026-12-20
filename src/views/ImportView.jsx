import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { useImportQueue } from '../importQueue';
import { Btn, TopControls } from '../components/ui';
import { QuestionsEditor } from '../components/QuestionEditor';
import { ManualTextImportModal } from '../components/ManualTextImportModal';
import { PdfCropModal } from '../components/PdfCropModal';
import { IconAlertCircle, IconArrowLeft, IconArrowRight, IconFileText, IconRefresh, IconSparkles, IconUpload } from '../components/Icons';
import { cleanQuestion, getFolderAncestors, getQuestionIssues, isQuestionValid, LETTERS, uid } from '../utils';
import { playClick } from '../sound';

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
    isCancelled: !!q.isCancelled,
    hasImage: !!q.hasImage,
    possibleOcrError: !!q.possibleOcrError,
    sourcePageIndex: Number.isInteger(q.sourcePageIndex) ? q.sourcePageIndex : null,
    questionImage: q.questionImage || '',
    optionImages: q.optionImages || {},
    userNote: q.userNote || '',
  }));
}

export function ImportView({ reviewJob, defaultFolderId, onDone, onCancel, onQueued, goSettings }) {
  const { db, c, t, aiEnabled, settings, actions, toast } = useApp();
  const { enqueueFile, removeJob } = useImportQueue();
  const [phase, setPhase] = useState(reviewJob?.result ? 'preview' : 'idle');
  const [mode, setMode] = useState(reviewJob?.mode || (settings.parseMode === 'ai' && aiEnabled ? 'ai' : 'local'));
  const [error, setError] = useState('');
  const [baseTitle, setBaseTitle] = useState('');
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [folderId, setFolderId] = useState(reviewJob?.folderId || defaultFolderId || '');
  const [booklets, setBooklets] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [notice, setNotice] = useState('');
  const [hover, setHover] = useState(false);
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [issueCursor, setIssueCursor] = useState(-1);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [textImportOpen, setTextImportOpen] = useState(false);
  const [cropTarget, setCropTarget] = useState(null); // { questionId, index }
  const fileRef = useRef(null);

  // Hydrate preview directly from a completed background job (instant, non-blocking)
  useEffect(() => {
    if (!reviewJob?.result) return;
    const res = reviewJob.result;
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

    const title = res.title || (reviewJob.fileName || 'Test').replace(/\.pdf$/i, '') || 'Test';
    setBaseTitle(title);
    setBooklets(hydrated);
    setActiveIdx(0);
    setNameEdited(false);
    setName(hydrated.length > 1 && hydrated[0].label ? `${title} - ${hydrated[0].label}` : title);
    setFolderId(reviewJob.folderId || defaultFolderId || '');
    setNotice(res.aiError ? t('aiFallback', { msg: String(res.aiError).slice(0, 180) }) : '');
    setPhase('preview');
  }, [reviewJob]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeBooklet = booklets[activeIdx] || { label: '', questions: [], warnings: [], hasKey: false };
  const questions = activeBooklet.questions || [];
  const warnings = activeBooklet.warnings || [];

  const expectedMinOpts = useMemo(() => {
    const c4 = questions.filter((q) => (q.options?.length || 0) >= 4).length;
    return c4 >= Math.ceil(questions.length * 0.5) ? 4 : 2;
  }, [questions]);

  const issueIndices = useMemo(() => {
    const idxs = [];
    questions.forEach((q, i) => {
      if (getQuestionIssues(q, expectedMinOpts).length > 0) idxs.push(i);
    });
    return idxs;
  }, [questions, expectedMinOpts]);

  const jumpToNextIssue = () => {
    if (!issueIndices.length) return;
    playClick();
    const nextPos = (issueCursor + 1) % issueIndices.length;
    const targetIdx = issueIndices[nextPos];
    setIssueCursor(nextPos);
    setHighlightedIdx(targetIdx);
    requestAnimationFrame(() => {
      document.getElementById(`q-edit-${targetIdx}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    setTimeout(() => setHighlightedIdx((cur) => (cur === targetIdx ? -1 : cur)), 2000);
  };

  const applyManualText = (items, { overwrite = false } = {}) => {
    const byId = new Map((items || []).map((it) => [String(it.id), it]));
    setQuestions((prev) =>
      prev.map((q) => {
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
      })
    );
  };

  const setQuestions = (nextQs) => {
    setBooklets((prev) =>
      prev.map((b, i) => (i === activeIdx ? { ...b, questions: typeof nextQs === 'function' ? nextQs(b.questions) : nextQs } : b))
    );
  };

  // Enqueue chosen PDF(s) into the non-blocking background queue and return to Dashboard immediately!
  const pickFiles = (fileList) => {
    const arr = Array.from(fileList || []);
    if (!arr.length) return;
    let queued = 0;
    for (const file of arr) {
      if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
        setError(t('onlyPdf'));
        continue;
      }
      enqueueFile(file, { folderId: folderId || null, mode });
      queued++;
    }
    if (queued > 0 && onQueued) onQueued(folderId || null);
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
    if (w.code === 'ocr_error') return t('warnOcrError', { n: w.n });
    return '';
  };

  const save = () => {
    const cleaned = questions
      .map(cleanQuestion)
      .filter((q) => q.text && (q.isCancelled ? q.options.length >= 1 : q.options.length >= 2));
    if (!cleaned.some(isQuestionValid)) {
      toast(t('needAtLeast'));
      return;
    }
    const id = actions.addTest({
      name: name || 'Test',
      folderId: folderId || null,
      questions: cleaned,
      sourcePdfPath: reviewJob?.sourcePdfPath || '',
      sourceBookletLabel: activeBooklet.label || '',
      sourceBookletIndex: activeIdx,
    });
    if (reviewJob?.id) removeJob(reviewJob.id);
    onDone(id, folderId || null);
  };

  const saveAll = () => {
    let lastId = null;
    for (let i = 0; i < booklets.length; i++) {
      const b = booklets[i];
      const cleaned = b.questions
        .map(cleanQuestion)
        .filter((q) => q.text && (q.isCancelled ? q.options.length >= 1 : q.options.length >= 2));
      if (!cleaned.some(isQuestionValid)) continue;
      const testName =
        i === activeIdx && nameEdited && name.trim()
          ? name.trim()
          : b.label
            ? `${baseTitle || 'Test'} - ${b.label}`
            : `${baseTitle || 'Test'} (${i + 1})`;
      lastId = actions.addTest({
        name: testName,
        folderId: folderId || null,
        questions: cleaned,
        sourcePdfPath: reviewJob?.sourcePdfPath || '',
        sourceBookletLabel: b.label || '',
        sourceBookletIndex: i,
      });
    }
    if (!lastId) {
      toast(t('needAtLeast'));
      return;
    }
    if (reviewJob?.id) removeJob(reviewJob.id);
    onDone(lastId, folderId || null);
  };

  const reparseWithAi = () => {
    if (!reviewJob?.file) return;
    const f = reviewJob.file;
    if (reviewJob.id) removeJob(reviewJob.id);
    enqueueFile(f, { folderId: folderId || null, mode: 'ai' });
    if (onQueued) onQueued(folderId || null);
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
              pickFiles(e.dataTransfer.files);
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
              multiple
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                pickFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
          {error && <div className={`mt-4 rounded-xl border px-4 py-3 text-sm ${c.wrongBox} ${c.wrongText}`}>{error}</div>}
        </div>
      </div>
    );
  }

  // Preview & Manual Editor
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
                {db.folders
                  .map((f) => ({
                    id: f.id,
                    path: getFolderAncestors(db.folders, f.id)
                      .map((a) => a.name)
                      .join(' › '),
                  }))
                  .sort((a, b) => a.path.localeCompare(b.path))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.path}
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

          {/* Issue Filter Bar when structural/OCR/key issues remain */}
          {issueIndices.length > 0 && (
            <div className={`flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-4 py-3 ${c.warnBox}`}>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <IconAlertCircle size={16} />
                <span>{t('issuesFoundBar', { n: issueIndices.length })}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setIssuesOnly((v) => !v);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    issuesOnly ? c.primaryBtn : c.outlineBtn
                  }`}
                >
                  {issuesOnly ? t('showAllQuestions') : t('showIssuesOnly')}
                </button>
                <button
                  type="button"
                  onClick={jumpToNextIssue}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold ${c.outlineBtn}`}
                >
                  {t('nextIssue')} <IconArrowRight size={13} />
                </button>
              </div>
            </div>
          )}

          {aiEnabled && reviewJob?.file && reviewJob.result?.mode !== 'ai' && (
            <Btn kind="outline" onClick={reparseWithAi}>
              <IconRefresh size={15} /> {t('reparseWithAi')}
            </Btn>
          )}

          <QuestionsEditor
            questions={questions}
            setQuestions={setQuestions}
            onOpenPdfCrop={
              reviewJob?.file || reviewJob?.sourcePdfPath
                ? (q, idx) => setCropTarget({ questionId: q.id, index: idx })
                : null
            }
            visibleIndices={issuesOnly && issueIndices.length > 0 ? issueIndices : null}
            highlightedIdx={highlightedIdx}
            extraActions={
              <Btn kind="outline" onClick={() => setTextImportOpen(true)} disabled={!questions.length}>
                <IconFileText size={15} /> {t('manualTextImportMenu')}
              </Btn>
            }
          />
        </div>
      </div>
      {textImportOpen && (
        <ManualTextImportModal
          title={name}
          questions={questions}
          onClose={() => setTextImportOpen(false)}
          onApply={applyManualText}
        />
      )}
      {cropTarget && (() => {
        const targetQ = questions.find((x) => x.id === cropTarget.questionId);
        if (!targetQ) return null;
        return (
          <PdfCropModal
            filePath={reviewJob?.sourcePdfPath || ''}
            pdfFile={reviewJob?.file || null}
            initialPageIndex={targetQ.sourcePageIndex ?? 0}
            question={targetQ}
            onAttachImage={(tg, dataUrl) => {
              setQuestions((prev) =>
                prev.map((x) => {
                  if (x.id !== targetQ.id) return x;
                  if (tg === 'question') return { ...x, questionImage: dataUrl };
                  return { ...x, optionImages: { ...(x.optionImages || {}), [tg]: dataUrl } };
                })
              );
            }}
            onRemoveImage={(tg) => {
              setQuestions((prev) =>
                prev.map((x) => {
                  if (x.id !== targetQ.id) return x;
                  if (tg === 'question') return { ...x, questionImage: '' };
                  const nextOpts = { ...(x.optionImages || {}) };
                  delete nextOpts[tg];
                  return { ...x, optionImages: nextOpts };
                })
              );
            }}
            onClose={() => setCropTarget(null)}
          />
        );
      })()}
      <div className={`flex flex-wrap justify-end gap-3 border-t px-8 py-4 ${c.border} ${c.bg}`}>
        <Btn
          kind="outline"
          onClick={() => {
            if (reviewJob?.id) removeJob(reviewJob.id);
            onCancel();
          }}
        >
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

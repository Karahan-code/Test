import { useRef, useState } from 'react';
import { useApp } from '../i18n';
import { LETTERS, blankQuestion, formatStemForDisplay } from '../utils';
import { enrichWithAI } from '../ai';
import { Btn } from './ui';
import { ImageLightbox } from './ImageLightbox';
import { IconBan, IconCheck, IconCrop, IconFlag, IconImage, IconPlus, IconSparkles, IconTrash } from './Icons';

function toggleInlineTag(el, currentVal, tag, applyVal) {
  const val = String(currentVal || '');
  const openTag = `<${tag}>`;
  const closeTag = `</${tag}>`;
  if (!el) {
    applyVal(`${val}${openTag}${closeTag}`);
    return;
  }
  const start = el.selectionStart ?? val.length;
  const end = el.selectionEnd ?? val.length;
  const sel = val.slice(start, end);

  let nextVal;
  let nextStart;
  let nextEnd;

  // Case 1: selection itself starts with <tag> and ends with </tag>
  if (sel.toLowerCase().startsWith(openTag) && sel.toLowerCase().endsWith(closeTag) && sel.length >= openTag.length + closeTag.length) {
    const inner = sel.slice(openTag.length, sel.length - closeTag.length);
    nextVal = val.slice(0, start) + inner + val.slice(end);
    nextStart = start;
    nextEnd = start + inner.length;
  }
  // Case 2: selection is immediately surrounded by <tag> ... </tag>
  else if (
    start >= openTag.length &&
    val.slice(start - openTag.length, start).toLowerCase() === openTag &&
    val.slice(end, end + closeTag.length).toLowerCase() === closeTag
  ) {
    nextVal = val.slice(0, start - openTag.length) + sel + val.slice(end + closeTag.length);
    nextStart = start - openTag.length;
    nextEnd = nextStart + sel.length;
  }
  // Case 3: wrap selection (or insert empty tag pair at cursor)
  else {
    nextVal = val.slice(0, start) + openTag + sel + closeTag + val.slice(end);
    nextStart = start + openTag.length;
    nextEnd = nextStart + sel.length;
  }

  applyVal(nextVal);
  requestAnimationFrame(() => {
    try {
      el.focus();
      el.setSelectionRange(nextStart, nextEnd);
    } catch {
      /* ignore */
    }
  });
}

function FormatToolbar({ onBold, onUnderline, c, t, compact = false }) {
  const btnCls = `inline-flex items-center justify-center rounded-md border font-serif transition-colors ${
    compact ? 'h-6 w-6 text-[11px]' : 'h-6 px-2 text-xs'
  } ${c.outlineBtn}`;
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onBold}
        title={`${t('formatBold')} (Ctrl+B)`}
        className={`${btnCls} font-bold`}
      >
        B
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onUnderline}
        title={`${t('formatUnderline')} (Ctrl+U)`}
        className={`${btnCls} underline underline-offset-2`}
      >
        U
      </button>
    </div>
  );
}

function Field({ label, right, children }) {
  const { c } = useApp();
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label className={`block text-xs font-medium ${c.sub}`}>{label}</label>
        {right}
      </div>
      {children}
    </div>
  );
}

export function QuestionEditor({ q, index, onChange, onDelete, onOpenPdfCrop, cardId, highlighted = false }) {
  const { c, t } = useApp();
  const [zoomImg, setZoomImg] = useState('');
  const stemRef = useRef(null);
  const optRefs = useRef({});
  const inputCls = `w-full rounded-xl border px-3 py-2 text-sm outline-none ${c.input}`;
  const set = (patch) => onChange({ ...q, ...patch });

  const handleFormatKeyDown = (e, el, value, apply) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'u') {
        e.preventDefault();
        toggleInlineTag(el, value, 'u', apply);
      } else if (k === 'b') {
        e.preventDefault();
        toggleInlineTag(el, value, 'b', apply);
      }
    }
  };

  const setOpt = (i, patch) =>
    set({ options: q.options.map((o, idx) => (idx === i ? { ...o, ...patch } : o)) });

  const removeOpt = (i) => {
    if (q.options.length <= 2) return;
    const removedKey = q.options[i].key;
    const options = q.options.filter((_, idx) => idx !== i).map((o, idx) => ({ ...o, key: LETTERS[idx] }));
    const nextOptImgs = {};
    let ni = 0;
    for (let oi = 0; oi < q.options.length; oi++) {
      if (oi === i) continue;
      if (q.optionImages?.[oi]) nextOptImgs[ni] = q.optionImages[oi];
      ni++;
    }
    let correct = q.correct;
    if (correct === removedKey) correct = null;
    else if (correct && correct > removedKey) correct = String.fromCharCode(correct.charCodeAt(0) - 1);
    set({ options, optionImages: nextOptImgs, correct });
  };

  const removeOptionImage = (i) => {
    const next = { ...(q.optionImages || {}) };
    delete next[i];
    set({ optionImages: next });
  };

  const addOpt = () => {
    if (q.options.length >= 5) return;
    set({ options: [...q.options, { key: LETTERS[q.options.length], text: '', explanation: '' }] });
  };

  return (
    <div
      id={cardId}
      className={`rounded-2xl border p-5 transition-all ${c.card} ${
        highlighted ? `border-[#F59E0B] ring-2 ring-[#F59E0B]` : c.border
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-sm font-semibold ${c.text}`}>{t('questionN', { n: index + 1 })}</span>
          {q.isCancelled && (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${c.warnBox}`}>
              <IconBan size={12} /> {t('cancelledQuestionBadge')}
            </span>
          )}
          {!q.correct && (
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${c.warnBox}`}>
              {t('missingCorrect')}
            </span>
          )}
          {q.hasImage && (
            <button
              type="button"
              onClick={() => onOpenPdfCrop?.(q, index)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80 ${c.hintBox} ${c.hintText}`}
            >
              <IconImage size={12} /> {t('containsImage')}
            </button>
          )}
          {q.possibleOcrError && (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${c.warnBox}`}>
              ⚠ {t('possibleOcrError')}
            </span>
          )}
          {q.flagged && <IconFlag size={14} className={c.dangerText} />}
        </div>
        <div className="flex items-center gap-1.5">
          {onOpenPdfCrop && (
            <button
              type="button"
              onClick={() => onOpenPdfCrop(q, index)}
              title={t('viewPdfPage')}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${c.outlineBtn}`}
            >
              <IconCrop size={12} /> {t('viewPdfPage')}
            </button>
          )}
          {onDelete && (
            <button onClick={onDelete} title={t('deleteQuestion')} className={`rounded-full p-1.5 ${c.ghostBtn}`}>
              <IconTrash size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <Field
          label={t('questionText')}
          right={
            <FormatToolbar
              c={c}
              t={t}
              onBold={() => toggleInlineTag(stemRef.current, q.text, 'b', (v) => set({ text: v }))}
              onUnderline={() => toggleInlineTag(stemRef.current, q.text, 'u', (v) => set({ text: v }))}
            />
          }
        >
          <textarea
            ref={stemRef}
            rows={Math.min(8, Math.max(2, (q.text || '').split('\n').length + 1))}
            value={q.text}
            onChange={(e) => set({ text: e.target.value })}
            onKeyDown={(e) => handleFormatKeyDown(e, stemRef.current, q.text, (v) => set({ text: v }))}
            onBlur={() => {
              const formatted = formatStemForDisplay(q.text);
              if (formatted !== q.text) set({ text: formatted });
            }}
            className={`${inputCls} resize-y leading-relaxed`}
          />
        </Field>

        {q.questionImage && (
          <div className="flex items-start gap-2.5">
            <img
              src={q.questionImage}
              alt={t('questionImageTarget')}
              onClick={() => setZoomImg(q.questionImage)}
              className={`max-h-36 cursor-zoom-in rounded-xl border object-contain ${c.border}`}
            />
            <button
              type="button"
              onClick={() => set({ questionImage: '' })}
              title={t('removeImage')}
              className={`rounded-full p-1.5 ${c.ghostBtn} ${c.dangerText}`}
            >
              <IconTrash size={14} />
            </button>
          </div>
        )}

        <div className="space-y-2.5">
          {q.options.map((o, i) => {
            const isCorrect = q.correct === o.key;
            const optImg = q.optionImages?.[i];
            return (
              <div
                key={o.key}
                className={`rounded-xl border p-2.5 ${isCorrect ? c.correctBox : `${c.border} ${c.bg}`}`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => set({ correct: o.key })}
                    title={t('markCorrect')}
                    className={`flex h-8 w-8 flex-none items-center justify-center rounded-full text-sm font-bold ${
                      isCorrect ? `${c.correctBg} text-[#FFFFFF]` : c.letterBadge
                    }`}
                  >
                    {isCorrect ? <IconCheck size={16} /> : o.key}
                  </button>
                  <input
                    ref={(el) => {
                      optRefs.current[i] = el;
                    }}
                    value={o.text}
                    placeholder={q.hasImage && !o.text ? t('imageOptionPlaceholder') : t('optionText', { k: o.key })}
                    onChange={(e) => setOpt(i, { text: e.target.value })}
                    onKeyDown={(e) => handleFormatKeyDown(e, optRefs.current[i], o.text, (v) => setOpt(i, { text: v }))}
                    className={inputCls}
                  />
                  <FormatToolbar
                    compact
                    c={c}
                    t={t}
                    onBold={() => toggleInlineTag(optRefs.current[i], o.text, 'b', (v) => setOpt(i, { text: v }))}
                    onUnderline={() => toggleInlineTag(optRefs.current[i], o.text, 'u', (v) => setOpt(i, { text: v }))}
                  />
                  <button
                    type="button"
                    onClick={() => removeOpt(i)}
                    disabled={q.options.length <= 2}
                    title={t('removeOption')}
                    className={`rounded-full p-1.5 disabled:opacity-30 ${c.ghostBtn}`}
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
                {optImg && (
                  <div className="mt-2 flex items-center gap-2">
                    <img
                      src={optImg}
                      alt={o.key}
                      onClick={() => setZoomImg(optImg)}
                      className={`max-h-20 cursor-zoom-in rounded-lg border object-contain ${c.border}`}
                    />
                    <button
                      type="button"
                      onClick={() => removeOptionImage(i)}
                      title={t('removeImage')}
                      className={`rounded-full p-1 ${c.ghostBtn} ${c.dangerText}`}
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                )}
                <input
                  value={o.explanation}
                  placeholder={t('optionExplanation')}
                  onChange={(e) => setOpt(i, { explanation: e.target.value })}
                  className={`${inputCls} mt-2 !py-1.5 text-xs`}
                />
              </div>
            );
          })}
          {q.options.length < 5 && (
            <button
              type="button"
              onClick={addOpt}
              className={`flex items-center gap-1.5 text-xs font-medium ${c.primaryText}`}
            >
              <IconPlus size={14} /> {t('addOption')}
            </button>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label={t('hintField')}>
            <textarea rows={2} value={q.hint} onChange={(e) => set({ hint: e.target.value })} className={`${inputCls} resize-y`} />
          </Field>
          <Field label={t('explanationField')}>
            <textarea
              rows={2}
              value={q.explanation}
              onChange={(e) => set({ explanation: e.target.value })}
              className={`${inputCls} resize-y`}
            />
          </Field>
        </div>
      </div>

      <ImageLightbox src={zoomImg} onClose={() => setZoomImg('')} />
    </div>
  );
}

/** List of editors + add question + AI enrich. Controlled: questions/setQuestions. */
export function QuestionsEditor({
  questions,
  setQuestions,
  onOpenPdfCrop = null,
  visibleIndices = null,
  highlightedIdx = -1,
  extraActions = null,
}) {
  const { c, t, aiEnabled, aiConfig, api, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);

  const runAI = async () => {
    setBusy(true);
    setProgress({ done: 0, total: questions.length });
    try {
      const r = await enrichWithAI({
        api,
        ai: aiConfig,
        questions,
        onProgress: (info) => {
          if (info && typeof info.done === 'number') setProgress({ done: info.done, total: info.total });
        },
      });
      setQuestions(r.questions);
      toast(t('aiEnrichDone', { n: r.filled }) + (r.guessed ? ' ' + t('aiGuessed') : ''));
    } catch (err) {
      toast(t('aiFailed', { msg: String(err.message || err).slice(0, 160) }));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const indicesToRender = Array.isArray(visibleIndices) ? visibleIndices : questions.map((_, i) => i);

  return (
    <div className="space-y-4">
      {(aiEnabled || extraActions) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {aiEnabled && (
            <Btn kind="outline" onClick={runAI} disabled={busy || !questions.length}>
              <IconSparkles size={16} className={busy ? 'spin' : ''} />
              {busy
                ? progress?.total
                  ? t('aiEnrichProgress', { done: progress.done, total: progress.total })
                  : t('aiEnriching')
                : t('aiEnrich')}
            </Btn>
          )}
          {extraActions}
        </div>
      )}
      {indicesToRender.map((i) => {
        const q = questions[i];
        if (!q) return null;
        return (
          <QuestionEditor
            key={q.id}
            cardId={`q-edit-${i}`}
            highlighted={highlightedIdx === i}
            q={q}
            index={i}
            onOpenPdfCrop={onOpenPdfCrop}
            onChange={(nq) => setQuestions(questions.map((x) => (x.id === q.id ? nq : x)))}
            onDelete={() => setQuestions(questions.filter((x) => x.id !== q.id))}
          />
        );
      })}
      <button
        onClick={() => setQuestions([...questions, blankQuestion()])}
        className={`flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed py-4 text-sm font-medium ${c.border} ${c.primaryText} ${c.cardHover}`}
      >
        <IconPlus size={16} /> {t('addQuestion')}
      </button>
    </div>
  );
}

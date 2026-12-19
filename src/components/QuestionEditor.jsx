import { useState } from 'react';
import { useApp } from '../i18n';
import { LETTERS, blankQuestion, formatStemForDisplay } from '../utils';
import { enrichWithAI } from '../ai';
import { Btn } from './ui';
import { IconPlus, IconSparkles, IconTrash, IconCheck, IconFlag, IconImage } from './Icons';

function Field({ label, children }) {
  const { c } = useApp();
  return (
    <div>
      <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{label}</label>
      {children}
    </div>
  );
}

export function QuestionEditor({ q, index, onChange, onDelete, cardId, highlighted = false }) {
  const { c, t } = useApp();
  const inputCls = `w-full rounded-xl border px-3 py-2 text-sm outline-none ${c.input}`;
  const set = (patch) => onChange({ ...q, ...patch });

  const setOpt = (i, patch) =>
    set({ options: q.options.map((o, idx) => (idx === i ? { ...o, ...patch } : o)) });

  const removeOpt = (i) => {
    if (q.options.length <= 2) return;
    const removedKey = q.options[i].key;
    const options = q.options.filter((_, idx) => idx !== i).map((o, idx) => ({ ...o, key: LETTERS[idx] }));
    let correct = q.correct;
    if (correct === removedKey) correct = null;
    else if (correct && correct > removedKey) correct = String.fromCharCode(correct.charCodeAt(0) - 1);
    set({ options, correct });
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
      <div className="mb-3 flex items-center justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-sm font-semibold ${c.text}`}>{t('questionN', { n: index + 1 })}</span>
          {!q.correct && (
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${c.warnBox}`}>
              {t('missingCorrect')}
            </span>
          )}
          {q.hasImage && (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${c.hintBox} ${c.hintText}`}>
              <IconImage size={12} /> {t('containsImage')}
            </span>
          )}
          {q.possibleOcrError && (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${c.warnBox}`}>
              ⚠ {t('possibleOcrError')}
            </span>
          )}
          {q.flagged && <IconFlag size={14} className={c.dangerText} />}
        </div>
        {onDelete && (
          <button onClick={onDelete} title={t('deleteQuestion')} className={`rounded-full p-1.5 ${c.ghostBtn}`}>
            <IconTrash size={16} />
          </button>
        )}
      </div>

      <div className="space-y-3">
        <Field label={t('questionText')}>
          <textarea
            rows={Math.min(8, Math.max(2, (q.text || '').split('\n').length + 1))}
            value={q.text}
            onChange={(e) => set({ text: e.target.value })}
            onBlur={() => {
              const formatted = formatStemForDisplay(q.text);
              if (formatted !== q.text) set({ text: formatted });
            }}
            className={`${inputCls} resize-y leading-relaxed`}
          />
        </Field>

        <div className="space-y-2.5">
          {q.options.map((o, i) => {
            const isCorrect = q.correct === o.key;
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
                    value={o.text}
                    placeholder={q.hasImage && !o.text ? t('imageOptionPlaceholder') : t('optionText', { k: o.key })}
                    onChange={(e) => setOpt(i, { text: e.target.value })}
                    className={inputCls}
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
    </div>
  );
}

/** List of editors + add question + AI enrich. Controlled: questions/setQuestions. */
export function QuestionsEditor({ questions, setQuestions, visibleIndices = null, highlightedIdx = -1, extraActions = null }) {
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

import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, ConfirmModal, Menu, Modal, TopControls } from '../components/ui';
import { QuestionEditor } from '../components/QuestionEditor';
import { QuestionStem } from '../components/QuestionStem';
import { SettingsPanel } from './SettingsView';
import { enrichWithAI } from '../ai';
import { cleanQuestion, computeScore, formatDuration, isQuestionValid, uid } from '../utils';
import {
  IconArrowLeft,
  IconArrowRight,
  IconBulb,
  IconCheck,
  IconClock,
  IconDots,
  IconFlag,
  IconPencil,
  IconSettings,
  IconSparkles,
  IconX,
} from '../components/Icons';

export function QuizView({ session, onFinish, onExit, onRequestEnrich }) {
  const { db, c, t, aiEnabled, aiConfig, scoring, api, actions, toast } = useApp();
  const { mode, kind, limitSec, testId } = session;
  const study = mode === 'study';

  const [questions, setQuestions] = useState(session.questions);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [hintOpen, setHintOpen] = useState({});
  const [explainOpen, setExplainOpen] = useState({});
  const [busy, setBusy] = useState(null); // 'hint' | 'explain'
  const [modal, setModal] = useState(null);
  const [draft, setDraft] = useState(null);
  const [, setTick] = useState(0);
  const startedAt = useRef(Date.now());
  const finished = useRef(false);
  const hintRef = useRef(null);
  const explainRef = useRef(null);

  // Sync hints & per-option explanations live if background AI enrichment finishes while solving
  const liveTest = db.tests.find((x) => x.id === testId);
  useEffect(() => {
    if (!liveTest) return;
    const byId = new Map(liveTest.questions.map((x) => [x.id, x]));
    setQuestions((prev) =>
      prev.map((pq) => {
        const latest = byId.get(pq.id);
        if (!latest) return pq;
        const same =
          pq.hint === latest.hint &&
          pq.explanation === latest.explanation &&
          pq.options.every((o, i) => o.explanation === latest.options[i]?.explanation);
        return same ? pq : { ...pq, hint: latest.hint, explanation: latest.explanation, options: latest.options };
      })
    );
  }, [liveTest]);

  const q = questions[index];
  const total = questions.length;
  const answered = answers[q.id] || null;
  const showFb = study && !!answered;
  const isLast = index === total - 1;
  const elapsed = (Date.now() - startedAt.current) / 1000;
  const remaining = limitSec ? limitSec - elapsed : null;

  const hasOptionExpl = q.options.some((o) => o.explanation);
  const hasAnyExpl = !!q.explanation || hasOptionExpl;

  const hintText = useMemo(() => {
    if (q.hint) return q.hint;
    if (q.correct && q.options.length >= 3) {
      const wrong = q.options.find((o) => o.key !== q.correct);
      if (wrong) return t('hintFallback', { k: wrong.key });
    }
    return t('hintGeneric');
  }, [q, t]);

  // ---------------------------------------------------------------- actions
  const doFinish = () => {
    if (finished.current) return;
    finished.current = true;
    const r = computeScore(questions, answers, scoring);
    const attempt = {
      id: uid(),
      date: new Date().toISOString(),
      mode,
      kind,
      correct: r.correct,
      wrong: r.wrong,
      blank: r.blank,
      total: r.total,
      net: r.net,
      score: r.score,
      maxScore: r.maxScore,
      penaltyRule: r.penaltyRule,
      durationSec: Math.round((Date.now() - startedAt.current) / 1000),
      answers: Object.fromEntries(questions.map((qq) => [qq.id, answers[qq.id] || null])),
    };
    onFinish(attempt, questions);
  };

  const requestFinish = () => {
    const blanks = questions.filter((qq) => !answers[qq.id]).length;
    if (!study && blanks > 0) setModal({ type: 'blank', blanks });
    else doFinish();
  };

  const select = (key) => {
    if (!q.options.some((o) => o.key === key)) return;
    if (study) {
      if (answered) return;
      setAnswers((a) => ({ ...a, [q.id]: key }));
    } else {
      setAnswers((a) => {
        const n = { ...a };
        if (n[q.id] === key) delete n[q.id];
        else n[q.id] = key;
        return n;
      });
    }
  };

  const next = () => (isLast ? requestFinish() : setIndex((i) => i + 1));
  const prev = () => setIndex((i) => Math.max(0, i - 1));

  const persistQuestion = (nq) => {
    setQuestions((qs) => qs.map((x) => (x.id === nq.id ? nq : x)));
    actions.updateQuestion(testId, nq);
  };

  const generate = async (kindOfBusy) => {
    setBusy(kindOfBusy);
    try {
      const r = await enrichWithAI({ api, ai: aiConfig, questions: [q], onlyIds: [q.id] });
      if (r.questions[0] !== q) persistQuestion({ ...r.questions[0], flagged: q.flagged });
    } catch (err) {
      toast(t('aiFailed', { msg: String(err.message || err).slice(0, 120) }));
    } finally {
      setBusy(null);
    }
  };

  const toggleHint = () => {
    if (!study) return;
    const open = !hintOpen[q.id];
    setHintOpen((h) => ({ ...h, [q.id]: open }));
    if (open) {
      requestAnimationFrame(() => hintRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      if (!q.hint && aiEnabled && !busy) generate('hint');
    }
  };

  const toggleExplain = () => {
    if (!study) return;
    const open = !explainOpen[q.id];
    setExplainOpen((h) => ({ ...h, [q.id]: open }));
    if (open) {
      requestAnimationFrame(() => explainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      if (!hasAnyExpl && aiEnabled && !busy) generate('explain');
    }
  };

  const toggleFlag = () => {
    const nq = { ...q, flagged: !q.flagged };
    persistQuestion(nq);
    toast(nq.flagged ? t('flagged') : t('unflagged'));
  };

  // ---------------------------------------------------------------- effects
  const h = useRef({});
  h.current = { select, next, prev, toggleHint, doFinish };

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.querySelector('[data-modal]')) return;
      const k = e.key;
      if (/^[a-eA-E]$/.test(k)) {
        e.preventDefault();
        h.current.select(k.toUpperCase());
      } else if (k === 'ArrowRight' || k === 'Enter') {
        e.preventDefault();
        h.current.next();
      } else if (k === 'ArrowLeft') {
        e.preventDefault();
        h.current.prev();
      } else if (k === 'h' || k === 'H') {
        e.preventDefault();
        h.current.toggleHint();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (study) return;
    const id = setInterval(() => {
      setTick((n) => n + 1);
      if (limitSec && (Date.now() - startedAt.current) / 1000 >= limitSec) {
        toast(t('timeUp'));
        h.current.doFinish();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [study, limitSec]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- render helpers
  const optionStyle = (o) => {
    if (showFb && q.correct) {
      if (o.key === q.correct) return { box: c.correctBox, badge: `${c.correctBg} text-[#FFFFFF]` };
      if (o.key === answered) return { box: c.wrongBox, badge: `${c.wrongBg} text-[#FFFFFF]` };
      return { box: `${c.card} ${c.border} opacity-75`, badge: c.letterBadge };
    }
    if (answered === o.key) return { box: c.selectedBox, badge: `${c.primaryBg} text-[#FFFFFF]` };
    return {
      box: `${c.card} ${c.border} ${study && answered ? '' : c.borderHover}`,
      badge: c.letterBadge,
    };
  };

  const showOptionExplanations = showFb || (study && explainOpen[q.id]);
  const showGeneralExplanation = study && q.explanation && (explainOpen[q.id] || (showFb && !hasOptionExpl));

  const timer = !study && (
    <div
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold tabular-nums ${c.border} ${
        remaining !== null && remaining < 60 ? c.wrongText : c.text
      }`}
      title={remaining !== null ? t('timeLeft') : t('elapsed')}
    >
      <IconClock size={15} />
      {formatDuration(remaining !== null ? Math.max(0, remaining) : elapsed)}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      {/* top bar */}
      <div className="px-8 pt-5">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="flex items-baseline gap-3">
            <span className={`text-lg font-semibold tabular-nums ${c.text}`}>
              {index + 1}/{total}
            </span>
            {kind === 'retry' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('reviewSession')}</span>}
          </div>
          <div className="flex items-center gap-2">
            {timer}
            <TopControls />
            <Menu
              title={t('menu')}
              trigger={
                <span className={`flex h-9 w-9 items-center justify-center rounded-full border ${c.outlineBtn}`}>
                  <IconDots size={18} />
                </span>
              }
              items={[
                {
                  label: t('generateAiMenu'),
                  icon: <IconSparkles size={15} />,
                  onClick: () => liveTest && onRequestEnrich?.(liveTest),
                },
                {
                  label: t('editQuestion'),
                  icon: <IconPencil size={15} />,
                  onClick: () => {
                    setDraft(structuredClone(q));
                    setModal({ type: 'edit' });
                  },
                },
                {
                  label: q.flagged ? t('unreportQuestion') : t('reportQuestion'),
                  icon: <IconFlag size={15} />,
                  onClick: toggleFlag,
                },
                { label: t('settings'), icon: <IconSettings size={15} />, onClick: () => setModal({ type: 'settings' }) },
                { divider: true },
                { label: t('quitTest'), icon: <IconX size={15} />, danger: true, onClick: () => setModal({ type: 'quit' }) },
              ]}
            />
          </div>
        </div>
        <div className={`mx-auto mt-3 h-1 max-w-3xl overflow-hidden rounded-full ${c.track}`}>
          <div className={`h-full rounded-full transition-all ${c.primaryBg}`} style={{ width: `${((index + 1) / total) * 100}%` }} />
        </div>
      </div>

      {/* question + options */}
      <div className="flex-1 overflow-y-auto px-8 pb-6 pt-8">
        <div className="selectable mx-auto max-w-3xl">
          <QuestionStem
            text={q.text}
            flagged={q.flagged}
            flagIcon={<IconFlag size={18} className={`mr-2 inline ${c.dangerText}`} />}
          />

          <div className="space-y-3">
            {q.options.map((o) => {
              const st = optionStyle(o);
              const chosen = answered === o.key;
              const isRight = o.key === q.correct;
              return (
                <button
                  key={o.key}
                  onClick={() => select(o.key)}
                  className={`pop block w-full rounded-2xl border px-5 py-4 text-left transition-colors ${st.box} ${
                    showFb ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <span
                      className={`mt-px flex h-7 w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${st.badge}`}
                    >
                      {o.key}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className={`text-[15px] leading-relaxed ${o.text ? c.text : `${c.sub} italic`}`}>
                        {o.text || `[${t('containsImage')}]`}
                      </div>
                      {showFb && q.correct && chosen && isRight && (
                        <div className={`mt-2 flex items-center gap-1.5 text-sm font-bold ${c.correctText}`}>
                          <IconCheck size={17} /> {t('correct')}
                        </div>
                      )}
                      {showFb && q.correct && chosen && !isRight && (
                        <div className={`mt-2 flex items-center gap-1.5 text-sm font-bold ${c.wrongText}`}>
                          <IconX size={17} /> {t('wrong')}
                        </div>
                      )}
                      {showFb && q.correct && !chosen && isRight && (
                        <div className={`mt-2 flex items-center gap-1.5 text-sm font-bold ${c.correctText}`}>
                          <IconCheck size={17} /> {t('correctAnswer')}
                        </div>
                      )}
                      {showOptionExplanations && o.explanation && (
                        <p className={`mt-1.5 text-sm leading-relaxed ${c.sub}`}>{o.explanation}</p>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {!q.correct && study && answered && (
            <p className={`mt-3 text-sm ${c.sub}`}>{t('noCorrectSet')}</p>
          )}

          {study && hintOpen[q.id] && (
            <div ref={hintRef} className={`pop mt-5 rounded-2xl border px-5 py-4 ${c.hintBox}`}>
              <div className={`mb-1 flex items-center gap-2 text-sm font-bold ${c.hintText}`}>
                <IconBulb size={16} /> {t('hintTitle')}
              </div>
              <p className={`text-sm leading-relaxed ${c.text}`}>
                {busy === 'hint' ? <span className={c.sub}>{t('generating')}</span> : hintText}
              </p>
            </div>
          )}

          {study && explainOpen[q.id] && !hasAnyExpl && (
            <div ref={explainRef} className={`pop mt-5 rounded-2xl border px-5 py-4 ${c.card} ${c.border}`}>
              <p className={`text-sm ${c.sub}`}>{busy === 'explain' ? t('generating') : t('noExplanation')}</p>
            </div>
          )}

          {showGeneralExplanation && (
            <div ref={explainRef} className={`pop mt-5 rounded-2xl border px-5 py-4 ${c.card} ${c.border}`}>
              <div className={`mb-1 flex items-center gap-2 text-sm font-bold ${c.primaryText}`}>
                <IconSparkles size={16} /> {t('explanationTitle')}
              </div>
              <p className={`text-sm leading-relaxed ${c.text}`}>{q.explanation}</p>
            </div>
          )}
        </div>
      </div>

      {/* bottom bar */}
      <div className="px-8 pb-6 pt-2">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="flex items-center gap-3">
            {study && (
              <>
                <Btn kind="outline" onClick={toggleHint} className={hintOpen[q.id] ? c.primaryText : ''}>
                  <IconBulb size={16} /> {t('hint')}
                </Btn>
                <Btn kind="outline" onClick={toggleExplain}>
                  <IconSparkles size={16} /> {t('explain')}
                </Btn>
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={prev}
              disabled={index === 0}
              title={t('previous')}
              className={`flex h-10 w-10 items-center justify-center rounded-full border disabled:opacity-30 ${c.outlineBtn}`}
            >
              <IconArrowLeft size={16} />
            </button>
            <Btn onClick={next} className="!px-7 !py-2.5">
              {isLast ? t('finish') : t('next')}
              {!isLast && <IconArrowRight size={16} />}
            </Btn>
          </div>
        </div>
      </div>

      {/* modals */}
      {modal?.type === 'quit' && (
        <ConfirmModal
          title={t('quitTest')}
          message={t('quitConfirm')}
          confirmLabel={t('quitTest')}
          onClose={() => setModal(null)}
          onConfirm={onExit}
        />
      )}
      {modal?.type === 'blank' && (
        <ConfirmModal
          title={t('finish')}
          message={t('blankConfirm', { n: modal.blanks })}
          confirmLabel={t('finish')}
          danger={false}
          onClose={() => setModal(null)}
          onConfirm={doFinish}
        />
      )}
      {modal?.type === 'settings' && (
        <Modal title={t('settings')} width="max-w-2xl" onClose={() => setModal(null)}>
          <SettingsPanel />
        </Modal>
      )}
      {modal?.type === 'edit' && draft && (
        <Modal
          title={t('editQuestion')}
          width="max-w-3xl"
          onClose={() => setModal(null)}
          footer={
            <>
              <Btn kind="outline" onClick={() => setModal(null)}>
                {t('cancel')}
              </Btn>
              <Btn
                onClick={() => {
                  const cleaned = cleanQuestion(draft);
                  if (!isQuestionValid(cleaned)) {
                    toast(t('needAtLeast'));
                    return;
                  }
                  persistQuestion(cleaned);
                  setModal(null);
                  toast(t('saved'));
                }}
              >
                {t('save')}
              </Btn>
            </>
          }
        >
          <QuestionEditor q={draft} index={index} onChange={setDraft} />
        </Modal>
      )}
    </div>
  );
}

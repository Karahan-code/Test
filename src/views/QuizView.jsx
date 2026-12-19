import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, ConfirmModal, Menu, Modal, TopControls } from '../components/ui';
import { QuestionEditor } from '../components/QuestionEditor';
import { QuestionStem } from '../components/QuestionStem';
import { ManualTextImportModal } from '../components/ManualTextImportModal';
import { SettingsPanel } from './SettingsView';
import { enrichWithAI } from '../ai';
import { playClick, playComplete, playCorrect, playStep, playWrong } from '../sound';
import { cleanQuestion, computeScore, formatDuration, isQuestionValid, uid } from '../utils';
import {
  IconArrowLeft,
  IconArrowRight,
  IconBulb,
  IconCheck,
  IconClock,
  IconDots,
  IconFileText,
  IconFlag,
  IconGridMap,
  IconPencil,
  IconSettings,
  IconSparkles,
  IconStar,
  IconStarFilled,
  IconX,
} from '../components/Icons';

export function QuizView({ session, onFinish, onExit, onRequestEnrich }) {
  const { db, c, t, themeName, aiEnabled, aiConfig, scoring, api, actions, toast } = useApp();
  const { mode, kind, limitSec, testId } = session;
  const study = mode === 'study';
  const isDark = themeName === 'dark';

  const [questions, setQuestions] = useState(session.questions);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [eliminated, setEliminated] = useState({}); // { [q.id]: { [optKey]: true } }
  const [mapOpen, setMapOpen] = useState(false);
  const [hintOpen, setHintOpen] = useState({});
  const [explainOpen, setExplainOpen] = useState({});
  const [busy, setBusy] = useState(null); // 'hint' | 'explain'
  const [modal, setModal] = useState(null);
  const [draft, setDraft] = useState(null);
  const [, setTick] = useState(0);
  const startedAt = useRef(Date.now());
  const finished = useRef(false);
  const recordedIds = useRef(new Set());
  const hintRef = useRef(null);
  const explainRef = useRef(null);

  // Live sync hints, explanations & starred state if updated via background AI, text import, or starring
  const liveTest = testId ? db.tests.find((x) => x.id === testId) : null;
  useEffect(() => {
    if (!db.tests.length) return;
    const byKey = new Map();
    for (const tst of db.tests) {
      for (const qq of tst.questions || []) {
        byKey.set(`${tst.id}::${qq.id}`, qq);
      }
    }
    setQuestions((prev) =>
      prev.map((pq) => {
        const srcTestId = pq.sourceTestId || testId;
        const srcQid = pq.sourceQuestionId || pq.id;
        if (!srcTestId) return pq;
        const latest = byKey.get(`${srcTestId}::${srcQid}`);
        if (!latest) return pq;
        // Preserve shuffled option order while syncing option explanations by matching text or key
        const same =
          pq.hint === latest.hint &&
          pq.explanation === latest.explanation &&
          !!pq.starred === !!latest.starred &&
          pq.options.every((o) => {
            const match = latest.options.find((lo) => lo.text === o.text) || latest.options.find((lo) => lo.key === o.key);
            return !match || o.explanation === match.explanation;
          });
        if (same) return pq;
        const nextOpts = pq.options.map((o) => {
          const match = latest.options.find((lo) => lo.text === o.text) || latest.options.find((lo) => lo.key === o.key);
          return match ? { ...o, explanation: match.explanation } : o;
        });
        return {
          ...pq,
          hint: latest.hint,
          explanation: latest.explanation,
          starred: !!latest.starred,
          options: nextOpts,
        };
      })
    );
  }, [db.tests, testId]);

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

  const answeredCount = useMemo(() => questions.filter((qq) => !!answers[qq.id]).length, [questions, answers]);
  const blankCount = total - answeredCount;

  // ---------------------------------------------------------------- actions
  const doFinish = () => {
    if (finished.current) return;
    finished.current = true;

    // Record outcomes for every answered question not yet recorded (Exam Mode + remaining Study)
    const pendingOutcomes = [];
    for (const qq of questions) {
      const ans = answers[qq.id];
      if (!ans || !qq.correct) continue;
      const canonicalQid = qq.sourceQuestionId || qq.id;
      if (recordedIds.current.has(qq.id)) continue;
      recordedIds.current.add(qq.id);
      pendingOutcomes.push({ questionId: canonicalQid, isCorrect: ans === qq.correct });
    }
    if (pendingOutcomes.length) {
      actions.recordQuestionOutcomes(pendingOutcomes);
    }

    playComplete();
    const r = computeScore(questions, answers, scoring);
    const attempt = {
      id: uid(),
      date: new Date().toISOString(),
      mode,
      kind,
      testName: session.testName,
      folderIds: session.folderIds,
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
    // Left-click automatically clears eliminated (strikethrough) state on that option
    setEliminated((prev) => {
      if (!prev[q.id]?.[key]) return prev;
      const nextQ = { ...prev[q.id] };
      delete nextQ[key];
      return { ...prev, [q.id]: nextQ };
    });

    if (study) {
      if (answered) return;
      setAnswers((a) => ({ ...a, [q.id]: key }));
      if (q.correct) {
        const isRight = key === q.correct;
        if (isRight) playCorrect();
        else playWrong();
        if (!recordedIds.current.has(q.id)) {
          recordedIds.current.add(q.id);
          actions.recordQuestionOutcomes([{ questionId: q.sourceQuestionId || q.id, isCorrect: isRight }]);
        }
      } else {
        playStep();
      }
    } else {
      playStep();
      setAnswers((a) => {
        const n = { ...a };
        if (n[q.id] === key) delete n[q.id];
        else n[q.id] = key;
        return n;
      });
    }
  };

  const toggleEliminate = (qId, key) => {
    if (study && answers[qId]) return;
    playClick();
    setEliminated((prev) => {
      const cur = prev[qId] || {};
      const next = { ...cur };
      if (next[key]) delete next[key];
      else next[key] = true;
      return { ...prev, [qId]: next };
    });
  };

  const goTo = (nextIdx) => {
    const clamped = Math.max(0, Math.min(total - 1, nextIdx));
    if (clamped !== index) {
      playStep();
      setIndex(clamped);
    }
  };

  const next = () => (isLast ? requestFinish() : goTo(index + 1));
  const prev = () => goTo(index - 1);

  const persistQuestion = (nq) => {
    setQuestions((qs) => qs.map((x) => (x.id === nq.id ? nq : x)));
    const targetTestId = nq.sourceTestId || testId;
    if (targetTestId) {
      const canonical = { ...nq, id: nq.sourceQuestionId || nq.id };
      delete canonical.sourceTestId;
      delete canonical.sourceQuestionId;
      delete canonical.sourceTestName;
      actions.updateQuestion(targetTestId, canonical);
    }
  };

  const toggleStarCurrent = () => {
    playStep();
    const targetTestId = q.sourceTestId || testId;
    const targetQid = q.sourceQuestionId || q.id;
    const nextStar = !q.starred;
    setQuestions((qs) => qs.map((x) => (x.id === q.id ? { ...x, starred: nextStar } : x)));
    if (targetTestId) {
      actions.toggleStar(targetTestId, targetQid);
    }
    toast(nextStar ? t('starredAdded') : t('starredRemoved'));
  };

  const generate = async (kindOfBusy) => {
    setBusy(kindOfBusy);
    try {
      const r = await enrichWithAI({ api, ai: aiConfig, questions: [q], onlyIds: [q.id] });
      if (r.questions[0] !== q) persistQuestion({ ...r.questions[0], flagged: q.flagged, starred: q.starred });
    } catch (err) {
      toast(t('aiFailed', { msg: String(err.message || err).slice(0, 120) }));
    } finally {
      setBusy(null);
    }
  };

  const toggleHint = () => {
    if (!study) return;
    playStep();
    const open = !hintOpen[q.id];
    setHintOpen((h) => ({ ...h, [q.id]: open }));
    if (open) {
      requestAnimationFrame(() => hintRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      if (!q.hint && aiEnabled && !busy) generate('hint');
    }
  };

  const toggleExplain = () => {
    if (!study) return;
    playStep();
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
  h.current = { select, next, prev, toggleHint, toggleStarCurrent, toggleMap: () => setMapOpen((v) => !v), doFinish };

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
      } else if (k === 'g' || k === 'G') {
        e.preventDefault();
        playClick();
        h.current.toggleMap();
      } else if (k === 's' || k === 'S') {
        e.preventDefault();
        h.current.toggleStarCurrent();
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
  const optionStyle = (o, isEliminated) => {
    if (showFb && q.correct) {
      if (o.key === q.correct) return { box: c.correctBox, badge: `${c.correctBg} text-[#FFFFFF]` };
      if (o.key === answered) return { box: c.wrongBox, badge: `${c.wrongBg} text-[#FFFFFF]` };
      return { box: `${c.card} ${c.border} opacity-75`, badge: c.letterBadge };
    }
    if (answered === o.key) return { box: c.selectedBox, badge: `${c.primaryBg} text-[#FFFFFF]` };
    if (isEliminated) {
      return {
        box: `${c.card} ${c.border} opacity-45`,
        badge: c.letterBadge,
      };
    }
    return {
      box: `${c.card} ${c.border} ${study && answered ? '' : c.borderHover}`,
      badge: c.letterBadge,
    };
  };

  const mapCellClass = (qq, idx) => {
    const ans = answers[qq.id];
    const isCur = idx === index;
    const ring = isCur
      ? isDark
        ? 'ring-2 ring-[#4285F4] ring-offset-1 ring-offset-[#18191C]'
        : 'ring-2 ring-[#1A73E8] ring-offset-1 ring-offset-[#FFFFFF]'
      : '';

    if (ans) {
      if (study && qq.correct) {
        if (ans === qq.correct) {
          return `${ring} ${isDark ? 'border-[#34A853] bg-[#132218] text-[#34A853]' : 'border-[#1E8E3E] bg-[#E6F4EA] text-[#1E8E3E]'}`;
        }
        return `${ring} ${isDark ? 'border-[#EA4335] bg-[#261517] text-[#EA4335]' : 'border-[#D93025] bg-[#FCE8E6] text-[#D93025]'}`;
      }
      // Exam mode answered (blue-tinted)
      return `${ring} ${isDark ? 'border-[#4285F4] bg-[#14233B] text-[#8AB4F8]' : 'border-[#1A73E8] bg-[#E8F0FE] text-[#1A73E8]'}`;
    }

    return `${ring} ${isDark ? 'border-[#2D2F33] bg-[#1E1F22] text-[#E8EAED] hover:border-[#4285F4]' : 'border-[#DADCE0] bg-[#FFFFFF] text-[#202124] hover:border-[#1A73E8]'}`;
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

  const opticalDrawerContent = (
    <div className="flex h-full flex-col">
      <div className={`flex items-center justify-between border-b px-4 py-3.5 ${c.border}`}>
        <div className="flex items-center gap-2">
          <IconGridMap size={16} className={c.primaryText} />
          <span className={`text-sm font-semibold ${c.text}`}>{t('questionMap')}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            playClick();
            setMapOpen(false);
          }}
          title={t('close')}
          className={`rounded-full p-1 ${c.ghostBtn}`}
        >
          <IconX size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-5 gap-2">
          {questions.map((qq, idx) => (
            <button
              key={qq.id}
              type="button"
              onClick={() => goTo(idx)}
              className={`relative flex h-10 items-center justify-center rounded-xl border text-xs font-bold tabular-nums transition-all ${mapCellClass(
                qq,
                idx
              )}`}
            >
              {idx + 1}
              {qq.starred && (
                <span
                  title={t('starred')}
                  style={{ backgroundColor: '#F59E0B' }}
                  className="absolute right-1 top-1 h-2 w-2 rounded-full"
                />
              )}
            </button>
          ))}
        </div>
      </div>

      <div className={`space-y-2.5 border-t px-4 py-3.5 text-xs ${c.border}`}>
        <div className="flex flex-wrap gap-x-3 gap-y-1.5">
          {study ? (
            <>
              <span className={`inline-flex items-center gap-1.5 ${c.sub}`}>
                <span className={`h-2.5 w-2.5 rounded-sm ${c.correctBg}`} /> {t('legendCorrect')}
              </span>
              <span className={`inline-flex items-center gap-1.5 ${c.sub}`}>
                <span className={`h-2.5 w-2.5 rounded-sm ${c.wrongBg}`} /> {t('legendWrong')}
              </span>
            </>
          ) : (
            <span className={`inline-flex items-center gap-1.5 ${c.sub}`}>
              <span className={`h-2.5 w-2.5 rounded-sm ${c.primaryBg}`} /> {t('legendAnswered')}
            </span>
          )}
          <span className={`inline-flex items-center gap-1.5 ${c.sub}`}>
            <span className={`h-2.5 w-2.5 rounded-sm border ${c.border} ${c.card}`} /> {t('blankAnswer')}
          </span>
          <span className={`inline-flex items-center gap-1.5 ${c.sub}`}>
            <span style={{ backgroundColor: '#F59E0B' }} className="h-2.5 w-2.5 rounded-full" /> {t('starred')}
          </span>
        </div>
        <div className={`font-semibold tabular-nums ${c.text}`}>
          {t('mapSummary', { answered: answeredCount, total, blank: blankCount })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-full overflow-hidden">
      {/* Main Quiz Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* top bar */}
        <div className="px-8 pt-5">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className={`text-lg font-semibold tabular-nums ${c.text}`}>
                {index + 1}/{total}
              </span>
              {kind === 'retry' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('reviewSession')}</span>}
              {kind === 'mix' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('mixExam')}</span>}
              {kind === 'starred' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('starred')}</span>}
              {kind === 'mistakes' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('mistakeBank')}</span>}
              <button
                type="button"
                onClick={toggleStarCurrent}
                title={q.starred ? `${t('unstarQuestion')} (S)` : `${t('starQuestion')} (S)`}
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                  q.starred
                    ? isDark
                      ? 'border-[#F59E0B] bg-[#2A2310] text-[#F59E0B]'
                      : 'border-[#F59E0B] bg-[#FEF7E0] text-[#D97706]'
                    : c.outlineBtn
                }`}
              >
                {q.starred ? <IconStarFilled size={15} /> : <IconStar size={15} />}
              </button>
            </div>
            <div className="flex items-center gap-2">
              {timer}
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setMapOpen((v) => !v);
                }}
                title={`${t('questionMap')} (G)`}
                className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                  mapOpen ? c.primaryBtn : c.outlineBtn
                }`}
              >
                <IconGridMap size={15} />
                <span className="hidden sm:inline">{t('questionMap')}</span>
              </button>
              <TopControls />
              <Menu
                title={t('menu')}
                trigger={
                  <span className={`flex h-9 w-9 items-center justify-center rounded-full border ${c.outlineBtn}`}>
                    <IconDots size={18} />
                  </span>
                }
                items={[
                  liveTest && {
                    label: t('generateAiMenu'),
                    icon: <IconSparkles size={15} />,
                    onClick: () => onRequestEnrich?.(liveTest),
                  },
                  liveTest && {
                    label: t('manualTextImportMenu'),
                    icon: <IconFileText size={15} />,
                    onClick: () => setModal({ type: 'textImport' }),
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
            {q.sourceTestName && (
              <div className={`mb-2 text-xs font-medium ${c.sub}`}>{q.sourceTestName}</div>
            )}
            <QuestionStem
              text={q.text}
              flagged={q.flagged}
              flagIcon={<IconFlag size={18} className={`mr-2 inline ${c.dangerText}`} />}
            />

            <div className="space-y-3">
              {q.options.map((o) => {
                const isEliminated = !!eliminated[q.id]?.[o.key] && answered !== o.key && !showFb;
                const st = optionStyle(o, isEliminated);
                const chosen = answered === o.key;
                const isRight = o.key === q.correct;
                return (
                  <button
                    key={o.key}
                    onClick={() => select(o.key)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      toggleEliminate(q.id, o.key);
                    }}
                    className={`pop block w-full rounded-2xl border px-5 py-4 text-left transition-all ${st.box} ${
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
                        <div
                          className={`text-[15px] leading-relaxed ${
                            o.text ? c.text : `${c.sub} italic`
                          } ${isEliminated ? 'line-through' : ''}`}
                        >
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
      </div>

      {/* Optical Sheet Drawer — docked on wide screens (lg+), slide-over overlay on narrow windows */}
      {mapOpen && (
        <>
          <aside className={`hidden w-72 flex-none border-l lg:block ${c.sidebar} ${c.border}`}>
            {opticalDrawerContent}
          </aside>
          <div
            className={`fixed inset-0 z-[70] flex justify-end lg:hidden ${c.overlay}`}
            onMouseDown={(e) => e.target === e.currentTarget && setMapOpen(false)}
          >
            <aside className={`pop h-full w-72 max-w-[85vw] border-l shadow-2xl ${c.sidebar} ${c.border}`}>
              {opticalDrawerContent}
            </aside>
          </div>
        </>
      )}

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
      {modal?.type === 'textImport' && liveTest && (
        <ManualTextImportModal
          title={liveTest.name}
          questions={liveTest.questions}
          onClose={() => setModal(null)}
          onApply={(items, opts) => actions.mergeEnrichedQuestions(liveTest.id, items, opts)}
        />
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
                  persistQuestion({
                    ...cleaned,
                    sourceTestId: draft.sourceTestId,
                    sourceQuestionId: draft.sourceQuestionId,
                    sourceTestName: draft.sourceTestName,
                  });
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

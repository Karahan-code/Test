import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, ConfirmModal, Menu, Modal, TopControls } from '../components/ui';
import { QuestionEditor } from '../components/QuestionEditor';
import { QuestionStem } from '../components/QuestionStem';
import { ManualTextImportModal } from '../components/ManualTextImportModal';
import { PdfCropModal } from '../components/PdfCropModal';
import { ImageLightbox } from '../components/ImageLightbox';
import { SettingsPanel } from './SettingsView';
import { enrichWithAI } from '../ai';
import { playClick, playComplete, playCorrect, playStep, playWrong } from '../sound';
import { isTtsSupported, TTS_QUICK_SPEEDS, ttsEngine } from '../tts';
import { cleanQuestion, computeScore, formatDuration, getTestHintCoverage, isQuestionValid, uid } from '../utils';
import {
  IconArrowLeft,
  IconArrowRight,
  IconBan,
  IconBulb,
  IconCheck,
  IconClock,
  IconCrop,
  IconDots,
  IconFileText,
  IconFlag,
  IconGridMap,
  IconImage,
  IconMaximize,
  IconMinimize,
  IconNote,
  IconPause,
  IconPencil,
  IconPlay,
  IconSettings,
  IconSparkles,
  IconStar,
  IconStarFilled,
  IconStop,
  IconVolume,
  IconWrench,
  IconX,
} from '../components/Icons';

export function QuizView({ session, onFinish, onExit, onRequestEnrich, onRequestRescan, onFocusModeChange }) {
  const { db, c, t, themeName, settings, aiEnabled, aiConfig, scoring, api, actions, toast } = useApp();
  const { mode, kind, limitSec, testId } = session;
  const study = mode === 'study';
  const isDark = themeName === 'dark';
  const activeScoring = session.scoringOverride || scoring;

  const [questions, setQuestions] = useState(session.questions);
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min((session.questions?.length || 1) - 1, Number(session.initialIndex) || 0))
  );
  const [answers, setAnswers] = useState({});
  const [eliminated, setEliminated] = useState({}); // { [q.id]: { [optKey]: true } }
  const [mapOpen, setMapOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [hintOpen, setHintOpen] = useState({});
  const [explainOpen, setExplainOpen] = useState({});
  const [noteOpen, setNoteOpen] = useState({});
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedTick, setNoteSavedTick] = useState(false);
  const [ttsState, setTtsState] = useState(() => ttsEngine.getState());
  const [ttsRate, setTtsRate] = useState(() => Number(settings?.ttsRate) || 1.0);
  const [lightboxSrc, setLightboxSrc] = useState('');
  const [busy, setBusy] = useState(null); // 'hint' | 'explain'
  const [modal, setModal] = useState(null);
  const [draft, setDraft] = useState(null);
  const [, setTick] = useState(0);
  const startedAt = useRef(Date.now());
  const finished = useRef(false);
  const recordedIds = useRef(new Set());
  const hintRef = useRef(null);
  const explainRef = useRef(null);
  const noteRef = useRef(null);
  const noteSaveTimer = useRef(null);

  const liveTest = testId ? db.tests.find((x) => x.id === testId) : null;
  const liveTestCoverage = useMemo(() => (liveTest ? getTestHintCoverage(liveTest) : null), [liveTest]);

  // Subscribe to offline TTS engine state and auto-stop on unmount
  useEffect(() => {
    const unsub = ttsEngine.subscribe(setTtsState);
    return () => {
      unsub();
      ttsEngine.stop();
    };
  }, []);

  // Ensure fullscreen Focus Mode cleans up on unmount
  useEffect(() => {
    return () => {
      onFocusModeChange?.(false);
      api.setWindowFullScreen?.(false);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync hints, explanations, images, notes, & starred live from persisted tests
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
        const same =
          pq.hint === latest.hint &&
          pq.explanation === latest.explanation &&
          !!pq.starred === !!latest.starred &&
          (pq.userNote || '') === (latest.userNote || '') &&
          (pq.questionImage || '') === (latest.questionImage || '') &&
          JSON.stringify(pq.optionImages || {}) === JSON.stringify(latest.optionImages || {}) &&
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
          userNote: latest.userNote || '',
          questionImage: latest.questionImage || '',
          optionImages: latest.optionImages || {},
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

  // Sync note textarea draft & stop TTS cleanly whenever active question changes
  const prevIndexRef = useRef(index);
  useEffect(() => {
    setNoteDraft(q?.userNote || '');
    setNoteSavedTick(false);
    ttsEngine.stop();
    if (prevIndexRef.current !== index) {
      prevIndexRef.current = index;
      if (settings?.ttsAutoReadNext && isTtsSupported() && q) {
        ttsEngine.speakQuestion(q, {
          readOptions: settings.ttsReadOptions !== false,
          eliminated: eliminated[q.id] || {},
          rate: ttsRate,
          preferredVoiceUri: settings.ttsVoice || '',
        });
      }
    }
  }, [index, q?.id]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const toggleFocus = (nextVal) => {
    const next = typeof nextVal === 'boolean' ? nextVal : !focusMode;
    playClick();
    setFocusMode(next);
    onFocusModeChange?.(next);
    api.setWindowFullScreen?.(next);
  };

  const exitQuizClean = () => {
    ttsEngine.stop();
    if (focusMode) {
      setFocusMode(false);
      onFocusModeChange?.(false);
      api.setWindowFullScreen?.(false);
    }
    onExit();
  };

  const doFinish = () => {
    if (finished.current) return;
    finished.current = true;
    ttsEngine.stop();
    if (focusMode) {
      setFocusMode(false);
      onFocusModeChange?.(false);
      api.setWindowFullScreen?.(false);
    }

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
    const r = computeScore(questions, answers, activeScoring);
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

  const saveNoteNow = (val) => {
    clearTimeout(noteSaveTimer.current);
    const trimmed = String(val || '');
    setQuestions((qs) => qs.map((x) => (x.id === q.id ? { ...x, userNote: trimmed } : x)));
    const targetTestId = q.sourceTestId || testId;
    const targetQid = q.sourceQuestionId || q.id;
    if (targetTestId) {
      actions.updateQuestionNote(targetTestId, targetQid, trimmed);
    }
    setNoteSavedTick(true);
    setTimeout(() => setNoteSavedTick(false), 1400);
  };

  const onNoteChange = (val) => {
    setNoteDraft(val);
    setNoteSavedTick(false);
    clearTimeout(noteSaveTimer.current);
    noteSaveTimer.current = setTimeout(() => saveNoteNow(val), 400);
  };

  const toggleNote = () => {
    playStep();
    const open = !noteOpen[q.id];
    setNoteOpen((prevMap) => ({ ...prevMap, [q.id]: open }));
    if (open) {
      requestAnimationFrame(() => noteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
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

  const toggleReadAloud = () => {
    if (!isTtsSupported()) {
      toast(t('ttsNotSupported'));
      return;
    }
    playClick();
    if (ttsState.speaking) {
      ttsEngine.stop();
      return;
    }
    ttsEngine.speakQuestion(q, {
      readOptions: settings?.ttsReadOptions !== false,
      eliminated: eliminated[q.id] || {},
      rate: ttsRate,
      preferredVoiceUri: settings?.ttsVoice || '',
    });
  };

  const cycleTtsSpeed = () => {
    playClick();
    const curIdx = TTS_QUICK_SPEEDS.findIndex((r) => Math.abs(r - ttsRate) < 0.05);
    const nextRate = TTS_QUICK_SPEEDS[(curIdx + 1) % TTS_QUICK_SPEEDS.length];
    setTtsRate(nextRate);
    ttsEngine.setRate(nextRate);
  };

  const attachCroppedImage = (target, dataUrl) => {
    const targetTestId = q.sourceTestId || testId;
    const targetQid = q.sourceQuestionId || q.id;
    const nextImg = target === 'question' ? dataUrl : q.questionImage || '';
    const nextOptImgs = { ...(q.optionImages || {}) };
    if (typeof target === 'number') nextOptImgs[target] = dataUrl;

    setQuestions((qs) =>
      qs.map((x) => (x.id === q.id ? { ...x, questionImage: nextImg, optionImages: nextOptImgs } : x))
    );
    if (targetTestId) {
      actions.updateQuestionMedia(targetTestId, targetQid, { questionImage: nextImg, optionImages: nextOptImgs });
    }
  };

  const removeCroppedImage = (target) => {
    const targetTestId = q.sourceTestId || testId;
    const targetQid = q.sourceQuestionId || q.id;
    const nextImg = target === 'question' ? '' : q.questionImage || '';
    const nextOptImgs = { ...(q.optionImages || {}) };
    if (typeof target === 'number') delete nextOptImgs[target];

    setQuestions((qs) =>
      qs.map((x) => (x.id === q.id ? { ...x, questionImage: nextImg, optionImages: nextOptImgs } : x))
    );
    if (targetTestId) {
      actions.updateQuestionMedia(targetTestId, targetQid, { questionImage: nextImg, optionImages: nextOptImgs });
    }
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

  // ---------------------------------------------------------------- keyboard shortcuts
  const h = useRef({});
  h.current = {
    select,
    next,
    prev,
    toggleHint,
    toggleNote,
    toggleStarCurrent,
    toggleReadAloud,
    toggleFocus,
    focusMode,
    toggleMap: () => setMapOpen((v) => !v),
    doFinish,
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'F11') {
        e.preventDefault();
        h.current.toggleFocus();
        return;
      }
      if (e.key === 'Escape' && h.current.focusMode && !document.querySelector('[data-modal]')) {
        e.preventDefault();
        h.current.toggleFocus(false);
        return;
      }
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
      } else if (k === 'n' || k === 'N') {
        e.preventDefault();
        h.current.toggleNote();
      } else if (k === 'r' || k === 'R') {
        e.preventDefault();
        h.current.toggleReadAloud();
      } else if (k === 'f' || k === 'F') {
        e.preventDefault();
        h.current.toggleFocus();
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
  const optionStyle = (o, isEliminated, isSpoken) => {
    const speakRing = isSpoken ? 'ring-2 ring-[#4285F4]' : '';
    if (showFb && q.correct) {
      if (o.key === q.correct) return { box: `${c.correctBox} ${speakRing}`, badge: `${c.correctBg} text-[#FFFFFF]` };
      if (o.key === answered) return { box: `${c.wrongBox} ${speakRing}`, badge: `${c.wrongBg} text-[#FFFFFF]` };
      return { box: `${c.card} ${c.border} opacity-75 ${speakRing}`, badge: c.letterBadge };
    }
    if (answered === o.key) return { box: `${c.selectedBox} ${speakRing}`, badge: `${c.primaryBg} text-[#FFFFFF]` };
    if (isEliminated) {
      return {
        box: `${c.card} ${c.border} opacity-45`,
        badge: c.letterBadge,
      };
    }
    return {
      box: `${c.card} ${c.border} ${study && answered ? '' : c.borderHover} ${speakRing}`,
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

  const ttsControls = (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={toggleReadAloud}
        title={`${t('readAloud')} (R)`}
        className={`flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors ${
          ttsState.speaking ? c.selectedBox + ' ' + c.primaryText : c.outlineBtn
        }`}
      >
        <IconVolume size={14} />
        {!ttsState.speaking && <span className="hidden md:inline">{t('readAloud')}</span>}
      </button>
      {ttsState.speaking && (
        <>
          <button
            type="button"
            onClick={() => {
              playClick();
              ttsEngine.togglePause();
            }}
            title={ttsState.paused ? t('ttsResume') : t('ttsPause')}
            className={`flex h-8 w-8 items-center justify-center rounded-full border ${c.outlineBtn}`}
          >
            {ttsState.paused ? <IconPlay size={12} /> : <IconPause size={12} />}
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              ttsEngine.stop();
            }}
            title={t('ttsStop')}
            className={`flex h-8 w-8 items-center justify-center rounded-full border ${c.outlineBtn}`}
          >
            <IconStop size={11} />
          </button>
          <button
            type="button"
            onClick={cycleTtsSpeed}
            title={t('ttsSpeed')}
            className={`flex h-8 items-center rounded-full border px-2.5 text-[11px] font-bold tabular-nums ${c.outlineBtn}`}
          >
            {ttsRate}x
          </button>
        </>
      )}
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

  const sourceTestForQuestion = db.tests.find((x) => x.id === (q.sourceTestId || testId)) || liveTest;

  return (
    <div className="relative flex h-full overflow-hidden">
      {/* Main Quiz Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* top bar */}
        <div className={focusMode ? 'px-10 pt-6' : 'px-8 pt-5'}>
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`text-lg font-semibold tabular-nums ${c.text}`}>
                {index + 1}/{total}
              </span>
              {!focusMode && kind === 'retry' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('reviewSession')}</span>}
              {!focusMode && kind === 'mix' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('mixExam')}</span>}
              {!focusMode && kind === 'starred' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('starred')}</span>}
              {!focusMode && kind === 'mistakes' && <span className={`text-xs font-medium ${c.primaryText}`}>{t('mistakeBank')}</span>}
              {!focusMode && (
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
              )}
              {ttsControls}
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

              {focusMode ? (
                <Btn kind="outline" className="!px-3.5 !py-1.5 text-xs" onClick={() => toggleFocus(false)}>
                  <IconMinimize size={14} /> {t('exitFocusMode')}
                </Btn>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => toggleFocus(true)}
                    title={`${t('focusMode')} (F / F11)`}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border ${c.outlineBtn}`}
                  >
                    <IconMaximize size={15} />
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
                        label: liveTestCoverage?.hasAny ? t('editHintsTextMenu') : t('manualTextImportMenu'),
                        icon: <IconFileText size={15} />,
                        onClick: () => setModal({ type: 'textImport', editMode: !!liveTestCoverage?.hasAny }),
                      },
                      liveTest && {
                        label: t('rescanMenu'),
                        icon: <IconWrench size={15} />,
                        onClick: () => onRequestRescan?.(liveTest),
                      },
                      {
                        label: t('viewPdfPage'),
                        icon: <IconCrop size={15} />,
                        onClick: () => setModal({ type: 'pdfCrop' }),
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
                </>
              )}
            </div>
          </div>
          <div className={`mx-auto mt-3 h-1 max-w-3xl overflow-hidden rounded-full ${c.track}`}>
            <div className={`h-full rounded-full transition-all ${c.primaryBg}`} style={{ width: `${((index + 1) / total) * 100}%` }} />
          </div>
        </div>

        {/* question + options */}
        <div className={`flex-1 overflow-y-auto pb-6 ${focusMode ? 'px-10 pt-12' : 'px-8 pt-8'}`}>
          <div className="selectable mx-auto max-w-3xl">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {q.sourceTestName && <span className={`text-xs font-medium ${c.sub}`}>{q.sourceTestName}</span>}
              {q.isCancelled && (
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${c.warnBox}`}>
                  <IconBan size={13} /> {t('cancelledQuestionBadge')}
                </span>
              )}
              {q.hasImage && !focusMode && (
                <button
                  type="button"
                  onClick={() => setModal({ type: 'pdfCrop' })}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors hover:opacity-85 ${c.hintBox} ${c.hintText}`}
                >
                  <IconImage size={12} /> {t('containsImage')} · {t('viewPdfPage')}
                </button>
              )}
            </div>

            <div className={`rounded-2xl transition-all ${ttsState.activeStep === 'stem' ? 'ring-2 ring-[#4285F4] p-2 -m-2' : ''}`}>
              <QuestionStem
                text={q.text}
                flagged={q.flagged}
                flagIcon={<IconFlag size={18} className={`mr-2 inline ${c.dangerText}`} />}
              />
            </div>

            {q.questionImage && (
              <div className="mb-5">
                <img
                  src={q.questionImage}
                  alt={t('questionImageTarget')}
                  onClick={() => setLightboxSrc(q.questionImage)}
                  className={`max-h-72 cursor-zoom-in rounded-2xl border object-contain ${c.border}`}
                />
              </div>
            )}

            <div className="space-y-3">
              {q.options.map((o, optIdx) => {
                const isEliminated = !!eliminated[q.id]?.[o.key] && answered !== o.key && !showFb;
                const isSpoken = ttsState.activeStep === o.key;
                const st = optionStyle(o, isEliminated, isSpoken);
                const chosen = answered === o.key;
                const isRight = o.key === q.correct;
                const optImg = q.optionImages?.[optIdx];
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
                        {optImg && (
                          <img
                            src={optImg}
                            alt={o.key}
                            onClick={(e) => {
                              e.stopPropagation();
                              setLightboxSrc(optImg);
                            }}
                            className={`mb-2 max-h-28 cursor-zoom-in rounded-xl border object-contain ${c.border}`}
                          />
                        )}
                        <div
                          className={`text-[15px] leading-relaxed ${
                            o.text ? c.text : `${c.sub} italic`
                          } ${isEliminated ? 'line-through' : ''}`}
                        >
                          {o.text || (optImg ? '' : `[${t('containsImage')}]`)}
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
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className={`flex items-center gap-2 text-sm font-bold ${c.hintText}`}>
                    <IconBulb size={16} /> {t('hintTitle')}
                  </div>
                  {isTtsSupported() && !busy && (
                    <button
                      type="button"
                      onClick={() =>
                        ttsEngine.speakSnippet('hint', hintText, {
                          rate: ttsRate,
                          preferredVoiceUri: settings?.ttsVoice || '',
                        })
                      }
                      title={t('readAloud')}
                      className={`rounded-full p-1 ${c.ghostBtn}`}
                    >
                      <IconVolume size={14} />
                    </button>
                  )}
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
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className={`flex items-center gap-2 text-sm font-bold ${c.primaryText}`}>
                    <IconSparkles size={16} /> {t('explanationTitle')}
                  </div>
                  {isTtsSupported() && (
                    <button
                      type="button"
                      onClick={() =>
                        ttsEngine.speakSnippet('explanation', q.explanation, {
                          rate: ttsRate,
                          preferredVoiceUri: settings?.ttsVoice || '',
                        })
                      }
                      title={t('readAloud')}
                      className={`rounded-full p-1 ${c.ghostBtn}`}
                    >
                      <IconVolume size={14} />
                    </button>
                  )}
                </div>
                <p className={`text-sm leading-relaxed ${c.text}`}>{q.explanation}</p>
              </div>
            )}

            {/* Collapsible Personal Study Note */}
            {noteOpen[q.id] && (
              <div ref={noteRef} className={`pop mt-5 rounded-2xl border px-5 py-4 ${c.card} ${c.border}`}>
                <div className="mb-2 flex items-center justify-between">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${c.sub}`}>
                    <IconNote size={14} className={c.primaryText} /> {t('myNote')}
                  </span>
                  {noteSavedTick && (
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${c.correctText}`}>
                      <IconCheck size={13} /> {t('saved')}
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => onNoteChange(e.target.value)}
                  onBlur={() => saveNoteNow(noteDraft)}
                  placeholder={t('myNotePlaceholder')}
                  className={`w-full resize-y rounded-xl border px-3 py-2 text-sm leading-relaxed outline-none ${c.input}`}
                />
              </div>
            )}
          </div>
        </div>

        {/* bottom bar */}
        <div className={focusMode ? 'px-10 pb-8 pt-2' : 'px-8 pb-6 pt-2'}>
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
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
              <Btn
                kind="outline"
                onClick={toggleNote}
                title={`${t('myNote')} (N)`}
                className={noteOpen[q.id] ? c.primaryText : ''}
              >
                <span className="relative inline-flex items-center">
                  <IconNote size={15} />
                  {!!String(q.userNote || '').trim() && (
                    <span
                      style={{ backgroundColor: '#F59E0B' }}
                      className="absolute -right-1 -top-1 h-2 w-2 rounded-full"
                    />
                  )}
                </span>
                {t('myNote')}
              </Btn>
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

      {/* Lightbox */}
      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc('')} />

      {/* modals */}
      {modal?.type === 'quit' && (
        <ConfirmModal
          title={t('quitTest')}
          message={t('quitConfirm')}
          confirmLabel={t('quitTest')}
          onClose={() => setModal(null)}
          onConfirm={exitQuizClean}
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
          editMode={!!modal.editMode}
          onClose={() => setModal(null)}
          onApply={(items, opts) => actions.mergeEnrichedQuestions(liveTest.id, items, opts)}
        />
      )}
      {modal?.type === 'pdfCrop' && (
        <PdfCropModal
          filePath={sourceTestForQuestion?.sourcePdfPath || ''}
          initialPageIndex={q.sourcePageIndex ?? 0}
          question={q}
          onRelinkPdf={(newPath) => {
            if (sourceTestForQuestion?.id) actions.updateTest(sourceTestForQuestion.id, { sourcePdfPath: newPath });
          }}
          onAttachImage={attachCroppedImage}
          onRemoveImage={removeCroppedImage}
          onClose={() => setModal(null)}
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

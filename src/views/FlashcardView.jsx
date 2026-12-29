import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, TopControls } from '../components/ui';
import { QuestionStem } from '../components/QuestionStem';
import { RichQuestionText } from '../components/RichQuestionText';
import { FolderIcon } from '../components/FolderIcons';
import { ImageLightbox } from '../components/ImageLightbox';
import { playClick, playComplete, playCorrect, playStep, playWrong } from '../sound';
import { DEFAULT_FOLDER_COLOR, getFolderFullPath, getQuizFontStyle, QUIZ_FONT_STEPS } from '../utils';
import {
  IconArrowLeft,
  IconBan,
  IconBulb,
  IconCards,
  IconCheck,
  IconEye,
  IconHome,
  IconNote,
  IconRefresh,
  IconSparkles,
  IconX,
} from '../components/Icons';

/**
 * Flashcard Quick Review Mode ("Hızlı Kart / Flashcard Modu"):
 * Active-recall card flipping with optional Peek Options, Space to flip,
 * 1 = Again (re-queues card later in session), 2 = Got it (marks done & optionally clears Mistake Bank).
 */
export function FlashcardView({ session, onExit }) {
  const { db, c, t, themeName, settings, actions } = useApp();
  const isDark = themeName === 'dark';
  const initialCards = session.questions || [];
  const fromMistakeBank = session.kind === 'mistakes';

  const fontSizeKey = settings?.quizFontSize || 'md';
  const fontStyle = getQuizFontStyle(fontSizeKey);
  const fontIdx = Math.max(0, QUIZ_FONT_STEPS.indexOf(fontSizeKey));
  const stepFontSize = (delta) => {
    const nextIdx = Math.max(0, Math.min(QUIZ_FONT_STEPS.length - 1, fontIdx + delta));
    if (nextIdx === fontIdx) return;
    playClick();
    actions.setSettings({ quizFontSize: QUIZ_FONT_STEPS[nextIdx] });
  };

  const liveTest = session.testId ? db.tests.find((x) => x.id === session.testId) : null;
  const breadcrumb = useMemo(() => {
    if (liveTest) {
      const fp = liveTest.folderId ? getFolderFullPath(db.folders, liveTest.folderId) : null;
      return {
        folderPath: fp?.path || '',
        icon: fp?.leafIcon || fp?.rootIcon || 'folder',
        iconColor: fp?.leafIconColor || fp?.rootIconColor || DEFAULT_FOLDER_COLOR,
        title: liveTest.name,
        fullTitle: fp?.path ? `${fp.path} › ${liveTest.name}` : liveTest.name,
      };
    }
    return {
      folderPath: '',
      icon: session.kind === 'starred' ? 'star' : 'layers',
      iconColor: session.kind === 'starred' ? '#F59E0B' : '#4285F4',
      title: session.testName || t('flashcardMode'),
      fullTitle: session.testName || t('flashcardMode'),
    };
  }, [liveTest, db.folders, session.kind, session.testName, t]);

  const [queue, setQueue] = useState(() => initialCards.map((q, idx) => ({ q, origIdx: idx })));
  const [cursor, setCursor] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [peekOpts, setPeekOpts] = useState(false);
  const [removeFromMistakes, setRemoveFromMistakes] = useState(fromMistakeBank);
  const [gotItIds, setGotItIds] = useState(() => new Set());
  const [againIds, setAgainIds] = useState(() => new Set());
  const [done, setDone] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState('');

  const curItem = queue[cursor] || null;
  const q = curItem?.q || null;

  const correctIdx = useMemo(() => {
    if (!q?.options?.length || !q.correct) return -1;
    return q.options.findIndex((o) => o.key === q.correct);
  }, [q]);
  const correctOpt = correctIdx >= 0 ? q.options[correctIdx] : null;
  const correctImg = correctIdx >= 0 ? q?.optionImages?.[correctIdx] : '';

  const flipCard = () => {
    playStep();
    setFlipped((f) => !f);
  };

  const advance = () => {
    setFlipped(false);
    setPeekOpts(false);
    if (cursor + 1 >= queue.length) {
      playComplete();
      setDone(true);
    } else {
      setCursor((idx) => idx + 1);
    }
  };

  const rateAgain = () => {
    if (!curItem) return;
    playWrong();
    setAgainIds((prev) => new Set(prev).add(curItem.q.id));
    // Re-queue 3 cards later (or at the end of the remaining deck) so the student practices it again
    setQueue((prev) => {
      const insertAt = Math.min(prev.length, cursor + 4);
      const next = [...prev];
      next.splice(insertAt, 0, curItem);
      return next;
    });
    setFlipped(false);
    setPeekOpts(false);
    setCursor((idx) => idx + 1);
  };

  const rateGotIt = () => {
    if (!curItem) return;
    playCorrect();
    const qId = curItem.q.id;
    setGotItIds((prev) => new Set(prev).add(qId));
    if (fromMistakeBank && removeFromMistakes) {
      actions.markQuestionMastered(curItem.q.sourceQuestionId || qId, true);
    }
    advance();
  };

  const retryAgainCards = () => {
    const subset = initialCards.filter((card) => againIds.has(card.id));
    if (!subset.length) return;
    playClick();
    setQueue(subset.map((card, idx) => ({ q: card, origIdx: idx })));
    setCursor(0);
    setFlipped(false);
    setPeekOpts(false);
    setGotItIds(new Set());
    setAgainIds(new Set());
    setDone(false);
  };

  // Keyboard shortcuts: Space = Flip, 1 = Again, 2 = Got it
  const handlers = useRef({});
  handlers.current = { flipCard, rateAgain, rateGotIt, flipped, done };

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.querySelector('[data-modal]')) return;
      if (handlers.current.done) return;

      if (e.key === ' ') {
        e.preventDefault();
        handlers.current.flipCard();
      } else if (e.key === '1' && handlers.current.flipped) {
        e.preventDefault();
        handlers.current.rateAgain();
      } else if (e.key === '2' && handlers.current.flipped) {
        e.preventDefault();
        handlers.current.rateGotIt();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (done || !q) {
    const againCount = initialCards.filter((card) => againIds.has(card.id)).length;
    return (
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between px-8 pb-3 pt-5">
          <div className="flex items-center gap-3">
            <IconCards size={22} className={c.primaryText} />
            <h1 className={`text-2xl font-bold tracking-tight ${c.text}`}>{t('flashcardCompleteTitle')}</h1>
          </div>
          <TopControls />
        </header>
        <div className="flex flex-1 flex-col items-center justify-center px-8 pb-12">
          <div className="w-full max-w-xl space-y-6 text-center">
            <p className={`text-sm ${c.sub}`}>{session.testName}</p>
            <div className="grid grid-cols-3 gap-4">
              <div className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
                <div className={`text-xs font-semibold uppercase tracking-wider ${c.sub}`}>{t('cardsReviewed')}</div>
                <div className={`mt-2 text-3xl font-bold tabular-nums ${c.text}`}>{initialCards.length}</div>
              </div>
              <div className={`rounded-2xl border p-5 ${c.correctBox}`}>
                <div className={`text-xs font-semibold uppercase tracking-wider ${c.sub}`}>{t('cardsGotIt')}</div>
                <div className={`mt-2 text-3xl font-bold tabular-nums ${c.correctText}`}>{gotItIds.size}</div>
              </div>
              <div className={`rounded-2xl border p-5 ${c.warnBox}`}>
                <div className={`text-xs font-semibold uppercase tracking-wider ${c.sub}`}>{t('cardsAgain')}</div>
                <div className="mt-2 text-3xl font-bold tabular-nums">{againCount}</div>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              {againCount > 0 && (
                <Btn onClick={retryAgainCards}>
                  <IconRefresh size={15} /> {t('retryAgainCards')} ({againCount})
                </Btn>
              )}
              <Btn kind="outline" onClick={onExit}>
                <IconHome size={15} /> {t('toDashboard')}
              </Btn>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pct = queue.length ? Math.round(((cursor + 1) / queue.length) * 100) : 0;

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <header className="px-8 pb-3 pt-5">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button onClick={onExit} className={`flex-none rounded-full p-2 ${c.ghostBtn}`} title={t('back')}>
              <IconArrowLeft size={18} />
            </button>
            <span className={`flex-none text-base font-bold tabular-nums ${c.text}`}>
              {cursor + 1}/{queue.length}
            </span>
            <span className={`hidden flex-none rounded-full border px-2.5 py-0.5 text-[11px] font-semibold sm:inline ${c.badgePdf}`}>
              {t('flashcardMode')}
            </span>
            <div
              title={breadcrumb.fullTitle}
              className={`flex min-w-0 max-w-[300px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${c.card} ${c.border}`}
            >
              <span style={{ color: breadcrumb.iconColor }} className="flex flex-none">
                <FolderIcon icon={breadcrumb.icon} size={13} />
              </span>
              <span className="truncate">
                {breadcrumb.folderPath && <span className={c.sub}>{breadcrumb.folderPath} › </span>}
                <strong className={`font-semibold ${c.text}`}>{breadcrumb.title}</strong>
              </span>
            </div>
          </div>
          <div className="flex flex-none items-center gap-2">
            <div className={`hidden h-9 items-center overflow-hidden rounded-full border sm:inline-flex ${c.border} ${c.card}`}>
              <button
                type="button"
                disabled={fontIdx <= 0}
                onClick={() => stepFontSize(-1)}
                title={t('fontSizeDecrease')}
                className={`h-full px-2 text-xs font-bold disabled:opacity-30 ${c.ghostBtn}`}
              >
                A-
              </button>
              <span className={`h-4 w-px ${isDark ? 'bg-[#2D2F33]' : 'bg-[#DADCE0]'}`} />
              <button
                type="button"
                disabled={fontIdx >= QUIZ_FONT_STEPS.length - 1}
                onClick={() => stepFontSize(1)}
                title={t('fontSizeIncrease')}
                className={`h-full px-2 text-xs font-bold disabled:opacity-30 ${c.ghostBtn}`}
              >
                A+
              </button>
            </div>
            <TopControls />
          </div>
        </div>
        <div className={`mx-auto mt-3 h-1 max-w-3xl overflow-hidden rounded-full ${c.track}`}>
          <div className={`h-full rounded-full transition-all ${c.primaryBg}`} style={{ width: `${pct}%` }} />
        </div>
      </header>

      {/* Flashcard Stage */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {fromMistakeBank && (
            <label className={`flex cursor-pointer items-center gap-2 self-end text-xs ${c.sub}`}>
              <input
                type="checkbox"
                checked={removeFromMistakes}
                onChange={(e) => setRemoveFromMistakes(e.target.checked)}
                className="accent-[#4285F4]"
              />
              <span>{t('removeGotItFromMistakes')}</span>
            </label>
          )}

          <div
            onClick={flipCard}
            className={`pop selectable min-h-[340px] cursor-pointer rounded-3xl border-2 p-7 transition-all ${
              flipped ? `${c.card} ${c.primaryBorder}` : `${c.card} ${c.border} ${c.borderHover}`
            }`}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${c.border} ${c.bg} ${c.sub}`}>
                  {flipped ? t('flashcardBack') : t('flashcardFront')}
                </span>
                {q.sourceTestName && <span className={`text-xs ${c.sub}`}>{q.sourceTestName}</span>}
                {q.isCancelled && (
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${c.warnBox}`}>
                    <IconBan size={12} /> {t('cancelledQuestionBadge')}
                  </span>
                )}
              </div>
              {!flipped && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playClick();
                    setPeekOpts((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${c.outlineBtn}`}
                >
                  <IconEye size={13} /> {peekOpts ? t('hideOptions') : t('peekOptions')}
                </button>
              )}
            </div>

            {!flipped ? (
              <div>
                <QuestionStem text={q.text} />
                {q.questionImage && (
                  <img
                    src={q.questionImage}
                    alt=""
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxSrc(q.questionImage);
                    }}
                    className={`mb-4 max-h-64 cursor-zoom-in rounded-2xl border object-contain ${c.border}`}
                  />
                )}
                {peekOpts && (
                  <div className="mt-4 space-y-2">
                    {q.options.map((o, oi) => (
                      <div key={o.key} className={`flex items-start gap-3 rounded-xl border px-4 py-2.5 text-sm ${c.border} ${c.bg}`}>
                        <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold ${c.letterBadge}`}>
                          {o.key}
                        </span>
                        <div className="flex-1">
                          {q.optionImages?.[oi] && (
                            <img src={q.optionImages[oi]} alt={o.key} className="mb-1.5 max-h-20 rounded-lg object-contain" />
                          )}
                          <span className={`${fontStyle.optionCls} ${c.text}`}>
                            <RichQuestionText text={o.text} />
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <p className={`mt-8 text-center text-xs ${c.sub}`}>{t('flashcardTapToFlip')}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Highlighted Correct Answer */}
                <div className={`rounded-2xl border p-4 ${c.correctBox}`}>
                  <div className={`mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${c.correctText}`}>
                    <IconCheck size={14} /> {t('correctAnswer')}
                  </div>
                  {correctOpt ? (
                    <div>
                      {correctImg && (
                        <img
                          src={correctImg}
                          alt={correctOpt.key}
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxSrc(correctImg);
                          }}
                          className={`mb-2 max-h-32 cursor-zoom-in rounded-xl border object-contain ${c.border}`}
                        />
                      )}
                      <div className={`font-bold ${fontStyle.flashCls} ${c.text}`}>
                        {correctOpt.key}) <RichQuestionText text={correctOpt.text} />
                      </div>
                      {correctOpt.explanation && (
                        <p className={`mt-1.5 text-sm leading-relaxed ${c.sub}`}>{correctOpt.explanation}</p>
                      )}
                    </div>
                  ) : (
                    <div className={`text-sm ${c.sub}`}>{t('noCorrectSet')}</div>
                  )}
                </div>

                {q.hint && (
                  <div className={`rounded-2xl border px-4 py-3 ${c.hintBox}`}>
                    <div className={`mb-1 flex items-center gap-1.5 text-xs font-bold ${c.hintText}`}>
                      <IconBulb size={14} /> {t('hintTitle')}
                    </div>
                    <p className={`text-sm leading-relaxed ${c.text}`}>{q.hint}</p>
                  </div>
                )}

                {q.explanation && (
                  <div className={`rounded-2xl border px-4 py-3 ${c.bg} ${c.border}`}>
                    <div className={`mb-1 flex items-center gap-1.5 text-xs font-bold ${c.primaryText}`}>
                      <IconSparkles size={14} /> {t('explanationTitle')}
                    </div>
                    <p className={`text-sm leading-relaxed ${c.text}`}>{q.explanation}</p>
                  </div>
                )}

                {q.options.some((o) => o.explanation && o.key !== q.correct) && (
                  <div className="space-y-1.5">
                    {q.options
                      .filter((o) => o.explanation && o.key !== q.correct)
                      .map((o) => (
                        <div key={o.key} className={`rounded-xl border px-3.5 py-2 text-xs ${c.border} ${c.bg}`}>
                          <span className={`font-bold ${c.text}`}>
                            {o.key}) <RichQuestionText text={o.text} />:{' '}
                          </span>
                          <span className={c.sub}>{o.explanation}</span>
                        </div>
                      ))}
                  </div>
                )}

                {q.userNote && (
                  <div className={`rounded-2xl border px-4 py-3 ${c.warnBox}`}>
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
                      <IconNote size={14} /> {t('myNote')}
                    </div>
                    <p className={`whitespace-pre-line text-sm leading-relaxed ${c.text}`}>{q.userNote}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer self-rating controls */}
      <div className={`border-t px-8 py-4 ${c.border}`}>
        <div className="mx-auto flex max-w-3xl items-center justify-center gap-3">
          {!flipped ? (
            <Btn className="!px-8 !py-2.5" onClick={flipCard}>
              {t('flashcardShowAnswer')} <span className="ml-1 opacity-75">(Space)</span>
            </Btn>
          ) : (
            <>
              <Btn kind="outline" className={`!px-6 !py-2.5 ${c.wrongText}`} onClick={rateAgain}>
                <IconX size={15} /> {t('flashcardAgain')} <span className="opacity-70">(1)</span>
              </Btn>
              <Btn className="!px-7 !py-2.5" onClick={rateGotIt}>
                <IconCheck size={15} /> {t('flashcardGotIt')} <span className="opacity-80">(2)</span>
              </Btn>
            </>
          )}
        </div>
      </div>

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc('')} />
    </div>
  );
}

import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  Lightbulb,
  MousePointerClick,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { SiteCopy } from '../i18n';
import { ReleaseInfo } from '../hooks/useRelease';
import { hexToRgba, ThemePalette } from '../theme';

interface LiveDemoSectionProps {
  palette: ThemePalette;
  t: SiteCopy;
  release: ReleaseInfo;
}

export function LiveDemoSection({ palette, t, release }: LiveDemoSectionProps) {
  const questions = t.demo.questions;
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [eliminated, setEliminated] = useState<Record<string, Record<string, boolean>>>({});
  const [showHint, setShowHint] = useState(false);
  const [showExplain, setShowExplain] = useState(false);
  const [finished, setFinished] = useState(false);

  const q = questions[idx] || questions[0];
  const picked = answers[q.id];
  const isAnswered = Boolean(picked);
  const qElim = eliminated[q.id] || {};
  const iconSrc = `${import.meta.env.BASE_URL}assets/icon.png`;

  const selectOption = (key: string) => {
    if (isAnswered) return;
    setAnswers((prev) => ({ ...prev, [q.id]: key }));
    // Clear eliminated marker if user decides to pick this option
    if (qElim[key]) {
      setEliminated((prev) => ({
        ...prev,
        [q.id]: { ...(prev[q.id] || {}), [key]: false },
      }));
    }
  };

  const toggleEliminate = (e: React.MouseEvent, key: string) => {
    e.preventDefault();
    if (isAnswered) return;
    setEliminated((prev) => {
      const cur = prev[q.id] || {};
      return { ...prev, [q.id]: { ...cur, [key]: !cur[key] } };
    });
  };

  const goStep = (nextIdx: number) => {
    if (nextIdx >= questions.length) {
      setFinished(true);
      return;
    }
    setIdx(Math.max(0, nextIdx));
    setShowHint(false);
    setShowExplain(false);
  };

  const reset = () => {
    setIdx(0);
    setAnswers({});
    setEliminated({});
    setShowHint(false);
    setShowExplain(false);
    setFinished(false);
  };

  // Real 4W = 1C 100-point scoring
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  for (const item of questions) {
    const a = answers[item.id];
    if (!a) blankCount++;
    else if (a === item.correct) correctCount++;
    else wrongCount++;
  }
  const net = correctCount - wrongCount / 4;
  const score = Math.max(0, (net / questions.length) * 100);

  return (
    <section id="demo" className="relative z-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="mx-auto max-w-4xl">
        <div className="mb-10 text-center">
          <div style={{ color: palette.accentGreen }} className="text-xs font-bold uppercase tracking-widest">
            {t.demo.eyebrow}
          </div>
          <h2
            style={{ color: palette.text }}
            className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl"
          >
            {t.demo.title}
          </h2>
          <p style={{ color: palette.subText }} className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed sm:text-base">
            {t.demo.subtitle}
          </p>
        </div>

        {/* Desktop App Window Replica */}
        <div
          style={{
            backgroundColor: palette.cardBg,
            borderColor: palette.border,
            boxShadow: `${palette.shadowWindow}, 0 0 70px -20px ${hexToRgba(
              palette.accentBlue,
              palette.isDark ? 0.22 : 0.12
            )}`,
          }}
          className="overflow-hidden rounded-3xl border"
        >
          {/* Window Chrome */}
          <div
            style={{
              backgroundColor: palette.surfaceBg,
              borderBottomColor: palette.border,
            }}
            className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3"
          >
            <div className="flex items-center gap-2.5">
              <img src={iconSrc} alt="" width={18} height={18} className="h-[18px] w-[18px] rounded" />
              <span style={{ color: palette.text }} className="text-xs font-bold">
                Test
              </span>
              {!finished && (
                <>
                  <span style={{ color: palette.mutedText }}>·</span>
                  <span
                    style={{
                      backgroundColor: palette.accentBlueFill,
                      color: palette.accentBlue,
                    }}
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  >
                    {q.tag}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-3">
              {!finished && (
                <span style={{ color: palette.subText }} className="text-xs font-bold tabular-nums">
                  {idx + 1} / {questions.length}
                </span>
              )}
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-[#34A853]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#EA4335]" />
              </div>
            </div>
          </div>

          {/* Progress Line */}
          <div style={{ backgroundColor: palette.trackBg }} className="h-[3px] w-full">
            <div
              style={{
                backgroundColor: palette.accentBlue,
                width: `${finished ? 100 : ((idx + 1) / questions.length) * 100}%`,
              }}
              className="h-full transition-all duration-300"
            />
          </div>

          {finished ? (
            /* 4W = 1C Results View */
            <div className="p-6 sm:p-8">
              <div className="text-center">
                <div
                  style={{
                    backgroundColor: palette.accentGreenFill,
                    borderColor: palette.accentGreenBorder,
                    color: palette.accentGreen,
                  }}
                  className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl border"
                >
                  <Check size={24} />
                </div>
                <h3 style={{ color: palette.text }} className="text-2xl font-extrabold">
                  {t.demo.resultTitle}
                </h3>
                <p style={{ color: palette.subText }} className="mt-1 text-sm">
                  {t.demo.resultSubtitle}
                </p>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <ResultMetric
                  palette={palette}
                  label={t.demo.metricCorrect}
                  value={String(correctCount)}
                  accent={palette.accentGreen}
                  fill={palette.accentGreenFill}
                  border={palette.accentGreenBorder}
                />
                <ResultMetric
                  palette={palette}
                  label={t.demo.metricWrong}
                  value={String(wrongCount)}
                  accent={palette.accentRed}
                  fill={palette.accentRedFill}
                  border={palette.accentRedBorder}
                />
                <ResultMetric
                  palette={palette}
                  label={t.demo.metricBlank}
                  value={String(blankCount)}
                  accent={palette.text}
                  fill={palette.surfaceBg}
                  border={palette.border}
                />
                <ResultMetric
                  palette={palette}
                  label={t.demo.metricNet}
                  value={net.toFixed(2)}
                  accent={palette.text}
                  fill={palette.surfaceBg}
                  border={palette.border}
                />
                <ResultMetric
                  palette={palette}
                  label={t.demo.metricScore}
                  value={score.toFixed(2)}
                  accent={palette.accentBlue}
                  fill={palette.accentBlueFill}
                  border={palette.accentBlueBorder}
                  wide
                />
              </div>

              <p style={{ color: palette.subText }} className="mt-4 text-center text-xs">
                {t.demo.formulaNote}
              </p>

              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={reset}
                  style={{
                    backgroundColor: palette.surfaceBg,
                    borderColor: palette.border,
                    color: palette.text,
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition-transform hover:scale-[1.02] sm:w-auto"
                >
                  <RotateCcw size={15} /> {t.demo.retryBtn}
                </button>
                <a
                  href={release.setupUrl}
                  target={release.setupUrl.endsWith('.exe') ? undefined : '_blank'}
                  rel="noopener noreferrer"
                  style={{ backgroundColor: palette.accentBlue, color: '#FFFFFF' }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold shadow-md transition-transform hover:scale-[1.02] sm:w-auto"
                >
                  <Download size={15} /> {t.demo.downloadBtn}
                </a>
              </div>
            </div>
          ) : (
            /* Active Question View */
            <div className="p-5 sm:p-8">
              {/* Right-click elimination hint pill */}
              <div
                style={{
                  backgroundColor: palette.surfaceBg,
                  borderColor: palette.border,
                  color: palette.subText,
                }}
                className="mb-5 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs"
              >
                <MousePointerClick size={13} style={{ color: palette.accentBlue }} />
                <span>{t.demo.tipRightClick}</span>
              </div>

              <h3
                style={{ color: palette.text }}
                className="text-lg font-bold leading-relaxed sm:text-xl"
              >
                {idx + 1}. {q.stem}
              </h3>

              {/* Stacked Option Cards A–E */}
              <div className="mt-5 space-y-2.5">
                {q.options.map((opt) => {
                  const isMine = picked === opt.key;
                  const isRight = opt.key === q.correct;
                  const isElim = !isAnswered && Boolean(qElim[opt.key]);

                  let boxBg = palette.surfaceBg;
                  let boxBorder = palette.border;
                  let badgeBg = palette.chipBg;
                  let badgeColor = palette.text;

                  if (isAnswered && isRight) {
                    boxBg = palette.accentGreenFill;
                    boxBorder = palette.accentGreen;
                    badgeBg = palette.accentGreen;
                    badgeColor = '#FFFFFF';
                  } else if (isAnswered && isMine && !isRight) {
                    boxBg = palette.accentRedFill;
                    boxBorder = palette.accentRed;
                    badgeBg = palette.accentRed;
                    badgeColor = '#FFFFFF';
                  }

                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => selectOption(opt.key)}
                      onContextMenu={(e) => toggleEliminate(e, opt.key)}
                      style={{
                        backgroundColor: boxBg,
                        borderColor: boxBorder,
                        opacity: isElim ? 0.5 : 1,
                      }}
                      className={`group block w-full rounded-2xl border px-4 py-3.5 text-left transition-all duration-150 ${
                        isAnswered ? 'cursor-default' : 'cursor-pointer hover:-translate-y-[1px]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          style={{ backgroundColor: badgeBg, color: badgeColor }}
                          className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-bold"
                        >
                          {isAnswered && isRight ? (
                            <Check size={14} />
                          ) : isAnswered && isMine && !isRight ? (
                            <X size={14} />
                          ) : (
                            opt.key
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              style={{ color: palette.text }}
                              className={`text-sm font-medium sm:text-[15px] ${isElim ? 'line-through' : ''}`}
                            >
                              {opt.text}
                            </span>
                            {isElim && (
                              <span
                                style={{
                                  backgroundColor: palette.chipBg,
                                  color: palette.subText,
                                }}
                                className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              >
                                {t.demo.eliminatedTag}
                              </span>
                            )}
                            {isAnswered && isRight && (
                              <span
                                style={{ color: palette.accentGreen }}
                                className="ml-auto text-xs font-bold"
                              >
                                ✓ {t.demo.correctBadge}
                              </span>
                            )}
                            {isAnswered && isMine && !isRight && (
                              <span
                                style={{ color: palette.accentRed }}
                                className="ml-auto text-xs font-bold"
                              >
                                ✕ {t.demo.wrongBadge}
                              </span>
                            )}
                          </div>

                          {isAnswered && (
                            <p
                              style={{ color: palette.subText }}
                              className="mt-1.5 text-xs leading-relaxed"
                            >
                              {opt.explanation}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Clue / Hint Box */}
              {showHint && (
                <div
                  style={{
                    backgroundColor: palette.accentBlueFill,
                    borderColor: palette.accentBlueBorder,
                  }}
                  className="mt-4 rounded-2xl border px-4 py-3 text-xs leading-relaxed sm:text-sm"
                >
                  <div
                    style={{ color: palette.accentBlue }}
                    className="mb-1 flex items-center gap-1.5 font-bold"
                  >
                    <Lightbulb size={14} /> {t.demo.hintTitle}
                  </div>
                  <p style={{ color: palette.text }}>{q.hint}</p>
                </div>
              )}

              {/* General Explanation Box */}
              {showExplain && (
                <div
                  style={{
                    backgroundColor: palette.surfaceBg,
                    borderColor: palette.border,
                  }}
                  className="mt-3 rounded-2xl border px-4 py-3 text-xs leading-relaxed sm:text-sm"
                >
                  <div
                    style={{ color: palette.accentBlue }}
                    className="mb-1 flex items-center gap-1.5 font-bold"
                  >
                    <Sparkles size={14} /> {t.demo.explanationTitle}
                  </div>
                  <p style={{ color: palette.text }}>{q.generalExplanation}</p>
                </div>
              )}

              {/* Bottom Action Bar matching real desktop app */}
              <div
                style={{ borderTopColor: palette.border }}
                className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-5"
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowHint((v) => !v)}
                    style={{
                      backgroundColor: showHint ? palette.accentBlueFill : 'transparent',
                      borderColor: showHint ? palette.accentBlue : palette.border,
                      color: showHint ? palette.accentBlue : palette.text,
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm"
                  >
                    <Lightbulb size={15} /> {t.demo.hintBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExplain((v) => !v)}
                    style={{
                      backgroundColor: showExplain ? palette.accentBlueFill : 'transparent',
                      borderColor: showExplain ? palette.accentBlue : palette.border,
                      color: showExplain ? palette.accentBlue : palette.text,
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm"
                  >
                    <Sparkles size={15} /> {t.demo.explainBtn}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => goStep(idx - 1)}
                      style={{
                        borderColor: palette.border,
                        color: palette.text,
                      }}
                      className="flex h-10 w-10 items-center justify-center rounded-full border transition-colors"
                      aria-label="Previous"
                    >
                      <ArrowLeft size={16} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => goStep(idx + 1)}
                    style={{ backgroundColor: palette.accentBlue, color: '#FFFFFF' }}
                    className="inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-bold shadow-sm transition-transform hover:scale-[1.02] sm:text-sm"
                  >
                    <span>{idx + 1 === questions.length ? t.demo.finishBtn : t.demo.nextBtn}</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function ResultMetric({
  palette,
  label,
  value,
  accent,
  fill,
  border,
  wide = false,
}: {
  palette: ThemePalette;
  label: string;
  value: string;
  accent: string;
  fill: string;
  border: string;
  wide?: boolean;
}) {
  return (
    <div
      style={{ backgroundColor: fill, borderColor: border }}
      className={`rounded-2xl border p-4 text-center ${wide ? 'col-span-2 sm:col-span-1' : ''}`}
    >
      <div style={{ color: palette.subText }} className="text-[10px] font-bold uppercase tracking-wider">
        {label}
      </div>
      <div style={{ color: accent }} className="mt-1.5 text-2xl font-extrabold tabular-nums">
        {value}
      </div>
    </div>
  );
}

import { useRef, useState } from 'react';
import { Check, FileWarning, Lightbulb, Sparkles } from 'lucide-react';
import { SiteCopy } from '../i18n';
import { hexToRgba, ThemePalette } from '../theme';
import { useSectionProgress } from '../hooks/useParallax';

interface PdfTransformStageProps {
  palette: ThemePalette;
  t: SiteCopy;
  reducedMotion: boolean;
}

/**
 * Signature scroll-scrubbed "PDF -> Test" transformation showcase:
 * Sticky 165vh section on desktop; compact interactive toggle/stacked stage on mobile.
 */
export function PdfTransformStage({ palette, t, reducedMotion }: PdfTransformStageProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrollP = useSectionProgress(sectionRef, reducedMotion);
  const [manualStep, setManualStep] = useState<number | null>(null);

  const p = manualStep !== null ? (manualStep === 0 ? 0.08 : manualStep === 1 ? 0.52 : 0.95) : scrollP;
  const activeStep = p < 0.36 ? 0 : p < 0.72 ? 1 : 2;

  // PDF smoothly rotates & slides left/fades between p=0.12..0.78
  const pdfOut = Math.max(0, Math.min(1, (p - 0.12) / 0.62));
  // Quiz card enters cleanly between p=0.22..0.82
  const quizIn = Math.max(0, Math.min(1, (p - 0.22) / 0.56));
  const showHint = p > 0.66;

  return (
    <section ref={sectionRef} className="relative z-10 px-4 py-16 sm:px-6 lg:min-h-[165vh] lg:px-8 lg:py-24">
      <div className="mx-auto max-w-6xl lg:sticky lg:top-24">
        <div className="mb-10 max-w-2xl">
          <div
            style={{ color: palette.accentBlue }}
            className="text-xs font-bold uppercase tracking-widest"
          >
            {t.transform.eyebrow}
          </div>
          <h2
            style={{ color: palette.text }}
            className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl"
          >
            {t.transform.title}
          </h2>
          <p style={{ color: palette.subText }} className="mt-3 text-sm leading-relaxed sm:text-base">
            {t.transform.subtitle}
          </p>
        </div>

        <div className="grid items-center gap-8 lg:grid-cols-12">
          {/* Visual Transformation Stage */}
          <div className="relative lg:col-span-7">
            <div
              style={{
                backgroundColor: palette.glassBg,
                borderColor: palette.border,
                backdropFilter: 'blur(14px)',
                WebkitBackdropFilter: 'blur(14px)',
                boxShadow: palette.shadowCard,
              }}
              className="relative min-h-[400px] overflow-hidden rounded-3xl border p-5 sm:min-h-[430px] sm:p-7"
            >
              {/* Layer 1: Realistic messy two-column exam PDF sheet */}
              <div
                style={{
                  transform: reducedMotion
                    ? 'none'
                    : `translate3d(${(-pdfOut * 46).toFixed(1)}px, ${(-pdfOut * 14).toFixed(1)}px, 0) rotate(${(
                        -pdfOut * 7
                      ).toFixed(2)}deg) scale(${(1 - pdfOut * 0.08).toFixed(3)})`,
                  opacity: reducedMotion ? 0.14 : Math.max(0.08, 1 - pdfOut * 0.92),
                  willChange: 'transform, opacity',
                }}
                className="relative rounded-2xl border border-[#D4D7DC] bg-[#FFFFFF] p-4 text-[#1F2328] shadow-lg sm:p-5"
              >
                {/* Diagonal sample watermark */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
                >
                  <span className="-rotate-30 select-none whitespace-nowrap text-2xl font-black tracking-wider text-[#9AA0A6]/35 sm:text-3xl">
                    {t.transform.pdfWatermark}
                  </span>
                </div>

                {/* PDF Header */}
                <div className="mb-3 flex items-center justify-between border-b border-[#E5E7EB] pb-2 text-[10px] font-bold text-[#4B5563]">
                  <span className="rounded bg-[#E8F0FE] px-1.5 py-0.5 text-[#1A73E8]">{t.transform.pdfHeader}</span>
                  <span className="inline-flex items-center gap-1 text-[#D93025]">
                    <FileWarning size={11} /> 2-Col PDF
                  </span>
                  <span className="text-base font-black text-[#111827]">A</span>
                </div>

                {/* Two-column body */}
                <div className="grid grid-cols-2 gap-3 text-[10px] leading-snug text-[#374151]">
                  <div className="space-y-1.5 border-r border-[#E5E7EB] pr-2.5">
                    <p className="font-bold text-[#111827]">11. {t.transform.quizQuestion}</p>
                    <p>A) {t.transform.quizOptions[0]}</p>
                    <p>B) {t.transform.quizOptions[1]}</p>
                    <p>C) {t.transform.quizOptions[2]}</p>
                    <p>D) {t.transform.quizOptions[3]}</p>
                    <p>E) Runtime</p>
                  </div>
                  <div className="space-y-1.5">
                    <p className="font-bold text-[#111827]">15. HTTPS varsayılan portu hangisidir?</p>
                    <p>A) 80 &nbsp; B) 404 &nbsp; C) 443</p>
                    <p>D) 500 &nbsp; E) 501</p>
                    <div className="mt-2 rounded bg-[#F3F4F6] p-1.5 text-[9px]">
                      <div className="mb-1 font-bold text-[#111827]">{t.transform.pdfKeyTitle}</div>
                      <div className="grid grid-cols-6 gap-0.5 text-center font-mono">
                        <span>10</span>
                        <span>11</span>
                        <span>12</span>
                        <span>13</span>
                        <span>14</span>
                        <span>15</span>
                        <span className="font-bold text-[#1E8E3E]">B</span>
                        <span className="rounded bg-[#E6F4EA] font-bold text-[#1E8E3E]">C</span>
                        <span className="font-bold text-[#1E8E3E]">A</span>
                        <span className="font-bold text-[#1E8E3E]">D</span>
                        <span className="font-bold text-[#1E8E3E]">E</span>
                        <span className="font-bold text-[#1E8E3E]">C</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Layer 2: Crisp Transformed Test Quiz Card */}
              <div
                style={{
                  backgroundColor: palette.cardBg,
                  borderColor: hexToRgba(palette.accentBlue, 0.55),
                  boxShadow: palette.shadowWindow,
                  transform: reducedMotion
                    ? 'translate3d(0, 0, 0)'
                    : `translate3d(${((1 - quizIn) * 44).toFixed(1)}px, ${((1 - quizIn) * 32).toFixed(1)}px, 0) scale(${(
                        0.93 +
                        quizIn * 0.07
                      ).toFixed(3)})`,
                  opacity: reducedMotion ? 1 : quizIn,
                  willChange: 'transform, opacity',
                }}
                className="absolute inset-4 flex flex-col justify-between rounded-2xl border p-5 sm:inset-6"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span
                      style={{
                        backgroundColor: palette.accentBlueFill,
                        borderColor: palette.accentBlueBorder,
                        color: palette.isDark ? '#8AB4F8' : '#1967D2',
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                    >
                      <Sparkles size={11} /> {t.transform.quizBadge}
                    </span>
                    <div
                      style={{ backgroundColor: palette.trackBg }}
                      className="h-1.5 w-24 overflow-hidden rounded-full"
                    >
                      <div
                        style={{ backgroundColor: palette.accentBlue, width: `${Math.round(35 + quizIn * 55)}%` }}
                        className="h-full rounded-full"
                      />
                    </div>
                  </div>

                  <h3 style={{ color: palette.text }} className="text-sm font-bold leading-snug sm:text-base">
                    {t.transform.quizQuestion}
                  </h3>

                  <div className="mt-3 space-y-2">
                    {t.transform.quizOptions.map((opt, idx) => {
                      const letter = ['A', 'B', 'C', 'D'][idx];
                      const isCorrect = idx === 2;
                      return (
                        <div
                          key={letter}
                          style={
                            isCorrect
                              ? {
                                  backgroundColor: palette.accentGreenFill,
                                  borderColor: palette.accentGreen,
                                }
                              : {
                                  backgroundColor: palette.surfaceBg,
                                  borderColor: palette.border,
                                }
                          }
                          className="rounded-xl border px-3 py-2 text-xs sm:text-sm"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              style={
                                isCorrect
                                  ? { backgroundColor: palette.accentGreen, color: '#FFFFFF' }
                                  : { backgroundColor: palette.chipBg, color: palette.text }
                              }
                              className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold"
                            >
                              {isCorrect ? <Check size={13} /> : letter}
                            </span>
                            <span style={{ color: palette.text }} className="font-medium">
                              {opt}
                            </span>
                            {isCorrect && (
                              <span
                                style={{ color: palette.accentGreen }}
                                className="ml-auto text-xs font-bold"
                              >
                                {t.transform.quizCorrect}
                              </span>
                            )}
                          </div>
                          {isCorrect && showHint && (
                            <p style={{ color: palette.subText }} className="mt-1.5 pl-8 text-[11px] leading-relaxed">
                              {t.transform.quizExpl}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Hint clue pill fades in at step 3 */}
                <div
                  style={{
                    backgroundColor: palette.accentBlueFill,
                    borderColor: palette.accentBlueBorder,
                    opacity: showHint ? 1 : 0.35,
                    transition: 'opacity 300ms ease-out',
                  }}
                  className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs"
                >
                  <Lightbulb size={14} style={{ color: palette.accentBlue }} className="flex-none" />
                  <span style={{ color: palette.text }} className="truncate">
                    <b style={{ color: palette.accentBlue }}>{t.transform.quizHintLabel}:</b>{' '}
                    {t.transform.quizHintText}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Sequential Progress Callouts (clickable to inspect anytime) */}
          <div className="space-y-3 lg:col-span-5">
            {t.transform.steps.map((st, idx) => {
              const active = activeStep === idx;
              const stepAccent =
                idx === 0 ? palette.accentBlue : idx === 1 ? palette.accentAmber : palette.accentGreen;
              return (
                <button
                  key={st.num}
                  type="button"
                  onClick={() => setManualStep((cur) => (cur === idx ? null : idx))}
                  style={{
                    backgroundColor: active ? palette.cardBg : palette.glassBg,
                    borderColor: active ? stepAccent : palette.border,
                    boxShadow: active
                      ? `0 12px 30px -10px ${hexToRgba(stepAccent, palette.isDark ? 0.35 : 0.2)}`
                      : 'none',
                    opacity: active ? 1 : 0.72,
                  }}
                  className="flex w-full items-start gap-4 rounded-2xl border p-4 text-left transition-all duration-200 hover:opacity-100"
                >
                  <span
                    style={{
                      backgroundColor: active ? stepAccent : palette.chipBg,
                      color: active ? '#FFFFFF' : palette.subText,
                    }}
                    className="flex h-9 w-9 flex-none items-center justify-center rounded-xl text-xs font-extrabold tabular-nums transition-colors"
                  >
                    {st.num}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div style={{ color: palette.text }} className="text-sm font-bold">
                      {st.title}
                    </div>
                    <p style={{ color: palette.subText }} className="mt-1 text-xs leading-relaxed">
                      {st.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

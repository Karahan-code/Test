import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  FileText,
  FolderKanban,
  GraduationCap,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { FeatureCardCopy, SiteCopy } from '../i18n';
import { hexToRgba, ThemePalette } from '../theme';
import { TiltCard } from './TiltCard';
import { useReducedMotion, useReveal } from '../hooks/useParallax';

interface BentoFeaturesSectionProps {
  palette: ThemePalette;
  t: SiteCopy;
}

export function BentoFeaturesSection({ palette, t }: BentoFeaturesSectionProps) {
  const { cards } = t.features;

  return (
    <section id="features" className="relative z-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="mx-auto max-w-6xl">
        <div className="mb-12 max-w-2xl">
          <div style={{ color: palette.accentBlue }} className="text-xs font-bold uppercase tracking-widest">
            {t.features.eyebrow}
          </div>
          <h2
            style={{ color: palette.text }}
            className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl"
          >
            {t.features.title}
          </h2>
          <p style={{ color: palette.subText }} className="mt-3 text-sm leading-relaxed sm:text-base">
            {t.features.subtitle}
          </p>
        </div>

        {/* Apple-style 12-column Bento Grid */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 1. Large Blue: Smart Two-Column PDF Engine */}
          <TiltCard palette={palette} accentHex={palette.accentBlue} delayMs={0} className="lg:col-span-7">
            <FeatureBody
              palette={palette}
              accent={palette.accentBlue}
              icon={<FileText size={20} />}
              card={cards.pdf}
            />
          </TiltCard>

          {/* 2. Emerald: Optional AI + Manual Text Importer */}
          <TiltCard palette={palette} accentHex={palette.accentGreen} delayMs={70} className="lg:col-span-5">
            <FeatureBody
              palette={palette}
              accent={palette.accentGreen}
              icon={<Sparkles size={20} />}
              card={cards.ai}
            />
          </TiltCard>

          {/* 3. Purple: Study, Exam & Flashcard Modes */}
          <TiltCard palette={palette} accentHex={palette.accentPurple} delayMs={120} className="lg:col-span-5">
            <FeatureBody
              palette={palette}
              accent={palette.accentPurple}
              icon={<GraduationCap size={20} />}
              card={cards.modes}
            />
          </TiltCard>

          {/* 4. Amber: Nested Colored Folders & Explorer Views */}
          <TiltCard palette={palette} accentHex={palette.accentAmber} delayMs={170} className="lg:col-span-7">
            <FeatureBody
              palette={palette}
              accent={palette.accentAmber}
              icon={<FolderKanban size={20} />}
              card={cards.folders}
            />
          </TiltCard>

          {/* 5. Wide Cyan: Animated Statistics & Mistake Bank with Live SVG Score Trend */}
          <TiltCard palette={palette} accentHex={palette.accentCyan} delayMs={210} className="lg:col-span-7">
            <FeatureBody
              palette={palette}
              accent={palette.accentCyan}
              icon={<BarChart3 size={20} />}
              card={cards.analytics}
            />
            <AnimatedScoreTrendMini
              palette={palette}
              targetLabel={t.features.svgTargetLabel}
              trendLabel={t.features.svgTrendLabel}
            />
          </TiltCard>

          {/* 6. Rose/Red: Offline TTS, Sound Effects & .testpack */}
          <TiltCard palette={palette} accentHex={palette.accentRed} delayMs={260} className="lg:col-span-5">
            <FeatureBody
              palette={palette}
              accent={palette.accentRed}
              icon={<Volume2 size={20} />}
              card={cards.extras}
            />
          </TiltCard>
        </div>
      </div>
    </section>
  );
}

function FeatureBody({
  palette,
  accent,
  icon,
  card,
}: {
  palette: ThemePalette;
  accent: string;
  icon: React.ReactNode;
  card: FeatureCardCopy;
}) {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-3">
        <div
          style={{ backgroundColor: hexToRgba(accent, palette.isDark ? 0.16 : 0.12), color: accent }}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-2xl"
        >
          {icon}
        </div>
        <span
          style={{
            backgroundColor: hexToRgba(accent, palette.isDark ? 0.14 : 0.1),
            borderColor: hexToRgba(accent, 0.35),
            color: accent,
          }}
          className="rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
        >
          {card.badge}
        </span>
      </div>

      <h3 style={{ color: palette.text }} className="mt-4 text-xl font-bold tracking-tight">
        {card.title}
      </h3>
      <p style={{ color: palette.subText }} className="mt-2 text-sm leading-relaxed">
        {card.desc}
      </p>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {card.highlights.map((item) => (
          <span
            key={item}
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
              color: palette.subText,
            }}
            className="rounded-full border px-2.5 py-1 text-[11px] font-medium"
          >
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Inline SVG Score Trend curve that smoothly draws left-to-right via strokeDashoffset on scroll reveal. */
function AnimatedScoreTrendMini({
  palette,
  targetLabel,
  trendLabel,
}: {
  palette: ThemePalette;
  targetLabel: string;
  trendLabel: string;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const pathRef = useRef<SVGPathElement | null>(null);
  const reduced = useReducedMotion();
  const revealed = useReveal(wrapRef, { threshold: 0.25, disabled: reduced });
  const [pathLen, setPathLen] = useState(520);

  useEffect(() => {
    if (pathRef.current) {
      try {
        setPathLen(pathRef.current.getTotalLength() || 520);
      } catch {
        /* ignore */
      }
    }
  }, []);

  const pts = [
    [16, 98],
    [66, 78],
    [116, 86],
    [166, 46],
    [216, 54],
    [266, 36],
    [316, 44],
    [366, 26],
    [416, 18],
  ];

  const d = pts.reduce((acc, pt, i) => {
    if (i === 0) return `M ${pt[0]} ${pt[1]}`;
    const prev = pts[i - 1];
    const cx = (prev[0] + pt[0]) / 2;
    return `${acc} C ${cx} ${prev[1]}, ${cx} ${pt[1]}, ${pt[0]} ${pt[1]}`;
  }, '');

  const areaD = `${d} L ${pts[pts.length - 1][0]} 112 L ${pts[0][0]} 112 Z`;
  const strokeHex = palette.accentCyan;
  const gridHex = palette.border;

  return (
    <div
      ref={wrapRef}
      style={{
        backgroundColor: palette.surfaceBg,
        borderColor: palette.border,
      }}
      className="mt-5 rounded-2xl border p-4"
    >
      <div className="mb-2 flex items-center justify-between text-[11px]">
        <span style={{ color: palette.subText }} className="font-semibold">
          {trendLabel}
        </span>
        <span
          style={{
            backgroundColor: palette.accentGreenFill,
            borderColor: palette.accentGreenBorder,
            color: palette.accentGreen,
          }}
          className="rounded-full border px-2 py-0.5 font-bold"
        >
          {targetLabel}
        </span>
      </div>

      <svg viewBox="0 0 432 118" className="h-28 w-full overflow-visible">
        <defs>
          <linearGradient id="bentoTrendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeHex} stopOpacity="0.30" />
            <stop offset="100%" stopColor={strokeHex} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[24, 54, 84, 112].map((y) => (
          <line key={y} x1="10" y1={y} x2="424" y2={y} stroke={gridHex} strokeDasharray="3 4" />
        ))}

        {/* Dashed Target Reference Line */}
        <line
          x1="10"
          y1="42"
          x2="424"
          y2="42"
          stroke={palette.accentGreen}
          strokeDasharray="5 4"
          strokeWidth="1.4"
          strokeOpacity="0.85"
        />

        {/* Gradient Area */}
        <path
          d={areaD}
          fill="url(#bentoTrendGrad)"
          style={{
            opacity: revealed ? 1 : 0,
            transition: 'opacity 700ms ease-out 250ms',
          }}
        />

        {/* Animated Drawing Curve */}
        <path
          ref={pathRef}
          d={d}
          fill="none"
          stroke={strokeHex}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            strokeDasharray: pathLen,
            strokeDashoffset: revealed ? 0 : pathLen,
            transition: 'stroke-dashoffset 1000ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />

        {/* Staggered Data Points */}
        {pts.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="4"
            fill={palette.surfaceBg}
            stroke={strokeHex}
            strokeWidth="2.4"
            style={{
              opacity: revealed ? 1 : 0,
              transition: `opacity 300ms ease-out ${320 + i * 55}ms`,
            }}
          />
        ))}
      </svg>
    </div>
  );
}

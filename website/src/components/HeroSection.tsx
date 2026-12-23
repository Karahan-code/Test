import {
  ArrowUpRight,
  Calculator,
  Download,
  FileText,
  Lightbulb,
  Package,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { SiteCopy } from '../i18n';
import { ReleaseInfo } from '../hooks/useRelease';
import { hexToRgba, ThemePalette } from '../theme';
import { useCoarsePointer, useSpringMouse } from '../hooks/useParallax';

interface HeroSectionProps {
  palette: ThemePalette;
  t: SiteCopy;
  release: ReleaseInfo;
  scrollY: number;
  reducedMotion: boolean;
}

const GITHUB_URL = 'https://github.com/Karahan-code/Test';

export function HeroSection({
  palette,
  t,
  release,
  scrollY,
  reducedMotion,
}: HeroSectionProps) {
  const coarse = useCoarsePointer();
  const mouse = useSpringMouse(reducedMotion || coarse);

  // Perspective straightens smoothly from rotateX(10deg) scale(0.96) -> rotateX(0deg) scale(1) as user scrolls 0..420px
  const flatten = reducedMotion ? 1 : Math.max(0, Math.min(1, scrollY / 420));
  const rotX = (1 - flatten) * 10;
  const scale = 0.96 + flatten * 0.04;
  const mouseRotY = reducedMotion || coarse ? 0 : mouse.x * 2.5;
  const mouseRotX = reducedMotion || coarse ? 0 : -mouse.y * 1.8;

  const badgeTransform = (mx: number, my: number, scrollFactor: number) => {
    if (reducedMotion) return 'translate3d(0, 0, 0)';
    const tx = coarse ? 0 : mouse.x * mx;
    const ty = (coarse ? 0 : mouse.y * my) - Math.min(120, scrollY * scrollFactor);
    return `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
  };

  const dashSrc = `${import.meta.env.BASE_URL}assets/dashboard.png`;
  const iconSrc = `${import.meta.env.BASE_URL}assets/icon.png`;

  const floatingBadges = [
    {
      label: t.hero.pills.pdf,
      icon: <FileText size={14} />,
      accent: palette.accentBlue,
      pos: '-left-4 top-10 xl:-left-10',
      mx: -18,
      my: -14,
      sf: 0.14,
    },
    {
      label: t.hero.pills.scoring,
      icon: <Calculator size={14} />,
      accent: palette.accentAmber,
      pos: '-right-4 top-14 xl:-right-10',
      mx: 20,
      my: -12,
      sf: 0.2,
    },
    {
      label: t.hero.pills.hints,
      icon: <Lightbulb size={14} />,
      accent: palette.accentGreen,
      pos: '-left-6 bottom-28 xl:-left-14',
      mx: -22,
      my: 16,
      sf: 0.11,
    },
    {
      label: t.hero.pills.pack,
      icon: <Package size={14} />,
      accent: palette.accentPurple,
      pos: '-right-6 bottom-32 xl:-right-12',
      mx: 16,
      my: 18,
      sf: 0.16,
    },
    {
      label: t.hero.pills.offline,
      icon: <WifiOff size={14} />,
      accent: palette.accentCyan,
      pos: 'right-12 -bottom-4',
      mx: 12,
      my: 10,
      sf: 0.08,
    },
  ];

  return (
    <section id="top" className="relative z-10 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pb-24 lg:pt-20">
      <div className="mx-auto max-w-5xl text-center">
        {/* Live GitHub Release Badge */}
        <div className="mb-6 flex flex-wrap items-center justify-center gap-2">
          <a
            href={release.releasePageUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              backgroundColor: palette.accentBlueFill,
              borderColor: palette.accentBlueBorder,
              color: palette.isDark ? '#8AB4F8' : '#1967D2',
            }}
            className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-transform hover:scale-[1.02]"
          >
            <Sparkles size={13} />
            <span>
              {release.version} · {t.hero.badgeSuffix}
            </span>
          </a>
          {release.totalDownloads > 0 && (
            <span
              style={{
                backgroundColor: palette.accentGreenFill,
                borderColor: palette.accentGreenBorder,
                color: palette.accentGreen,
              }}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold tabular-nums"
            >
              <Download size={12} />
              <span>
                {release.totalDownloads.toLocaleString()} {t.hero.downloadsLabel}
              </span>
            </span>
          )}
        </div>

        {/* Hero Headline */}
        <h1
          style={{ color: palette.text }}
          className="mx-auto max-w-4xl text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl lg:leading-[1.08]"
        >
          {t.hero.titleLine1}{' '}
          <span
            style={{
              backgroundImage: palette.isDark
                ? 'linear-gradient(135deg, #4285F4 0%, #60A5FA 52%, #34A853 100%)'
                : 'linear-gradient(135deg, #1A73E8 0%, #2563EB 52%, #1E8E3E 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            {t.hero.titleHighlight}
          </span>
        </h1>

        <p
          style={{ color: palette.subText }}
          className="mx-auto mt-5 max-w-2xl text-base leading-relaxed sm:text-lg"
        >
          {t.hero.subtitle}
        </p>

        {/* Primary & Secondary Download CTAs */}
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href={release.setupUrl}
            target={release.setupUrl.endsWith('.exe') ? undefined : '_blank'}
            rel="noopener noreferrer"
            style={{
              backgroundColor: palette.accentBlue,
              color: '#FFFFFF',
              boxShadow: `0 12px 32px -6px ${hexToRgba(palette.accentBlue, 0.5)}`,
            }}
            className="inline-flex w-full items-center justify-center gap-3 rounded-2xl px-6 py-3.5 text-left transition-transform hover:scale-[1.02] sm:w-auto"
          >
            <Download size={20} className="flex-none" />
            <span>
              <span className="block text-sm font-bold">{t.hero.ctaSetup}</span>
              <span className="block text-[11px] opacity-90">
                {release.setupSizeMB ? `${release.setupSizeMB} · ` : ''}
                {t.hero.ctaSetupSub}
              </span>
            </span>
          </a>

          <a
            href={release.portableUrl}
            target={release.portableUrl.endsWith('.exe') ? undefined : '_blank'}
            rel="noopener noreferrer"
            style={{
              backgroundColor: palette.glassBg,
              borderColor: palette.border,
              color: palette.text,
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
            }}
            className="inline-flex w-full items-center justify-center gap-3 rounded-2xl border px-6 py-3.5 text-left transition-transform hover:scale-[1.02] sm:w-auto"
          >
            <Package size={19} style={{ color: palette.accentBlue }} className="flex-none" />
            <span>
              <span className="block text-sm font-bold">{t.hero.ctaPortable}</span>
              <span style={{ color: palette.subText }} className="block text-[11px]">
                {release.portableSizeMB ? `${release.portableSizeMB} · ` : ''}
                {t.hero.ctaPortableSub}
              </span>
            </span>
          </a>
        </div>

        <div className="mt-4">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: palette.subText }}
            className="inline-flex items-center gap-1 text-xs font-medium transition-opacity hover:opacity-100"
          >
            <span>{t.hero.viewGithub}</span>
            <ArrowUpRight size={13} />
          </a>
        </div>
      </div>

      {/* Layered Dual-Parallax Hero Showcase Window */}
      <div className="relative mx-auto mt-14 max-w-5xl">
        {/* Floating glass badges reacting to mouse + scroll depth */}
        {floatingBadges.map((b) => (
          <div
            key={b.label}
            style={{
              backgroundColor: palette.glassBg,
              borderColor: hexToRgba(b.accent, 0.55),
              color: palette.text,
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              boxShadow: `0 12px 30px -8px ${hexToRgba(b.accent, 0.35)}`,
              transform: badgeTransform(b.mx, b.my, b.sf),
              willChange: 'transform',
            }}
            className={`pointer-events-none absolute z-20 hidden items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold lg:inline-flex ${b.pos}`}
          >
            <span style={{ color: b.accent }}>{b.icon}</span>
            <span>{b.label}</span>
          </div>
        ))}

        {/* 3D perspective window that flattens smoothly as user scrolls */}
        <div
          style={{
            transform: `perspective(1200px) rotateX(${(rotX + mouseRotX).toFixed(2)}deg) rotateY(${mouseRotY.toFixed(
              2
            )}deg) scale(${scale.toFixed(4)})`,
            transformOrigin: 'center top',
            willChange: 'transform',
            backgroundColor: palette.cardBg,
            borderColor: palette.border,
            boxShadow: `${palette.shadowWindow}, 0 0 80px -20px ${hexToRgba(
              palette.accentBlue,
              palette.isDark ? 0.25 : 0.14
            )}`,
          }}
          className="overflow-hidden rounded-2xl border sm:rounded-3xl"
        >
          {/* Sleek Window Titlebar */}
          <div
            style={{
              backgroundColor: palette.surfaceBg,
              borderBottomColor: palette.border,
            }}
            className="flex items-center justify-between border-b px-4 py-2.5"
          >
            <div className="flex items-center gap-2">
              <img src={iconSrc} alt="" width={16} height={16} className="h-4 w-4 rounded" />
              <span style={{ color: palette.subText }} className="truncate text-xs font-medium">
                {t.hero.windowCaption}
              </span>
            </div>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#34A853]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#EA4335]" />
            </div>
          </div>

          {/* Crisp v1.7.0 Screenshot */}
          <div className="relative bg-[#131314]">
            <img
              src={dashSrc}
              alt={t.hero.windowCaption}
              className="block w-full object-cover"
              loading="eager"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

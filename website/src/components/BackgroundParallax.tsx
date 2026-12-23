import { hexToRgba, ThemePalette } from '../theme';

interface BackgroundParallaxProps {
  palette: ThemePalette;
  scrollY: number;
  progress: number;
  reducedMotion: boolean;
}

/**
 * Global 2px top scroll progress bar + multi-depth GPU-composited ambient orbs & dot grid.
 * Strictly explicit HEX/RGBA colors — zero CSS variables.
 */
export function BackgroundParallax({
  palette,
  scrollY,
  progress,
  reducedMotion,
}: BackgroundParallaxProps) {
  const ySlow = reducedMotion ? 0 : Math.min(600, scrollY * 0.12);
  const yMid = reducedMotion ? 0 : Math.min(900, scrollY * 0.25);
  const yFast = reducedMotion ? 0 : Math.min(1200, scrollY * 0.4);
  const orbOpacity = palette.isDark ? 0.18 : 0.12;

  return (
    <>
      {/* Fixed 2px hairline top scroll progress bar (#4285F4 -> #34A853) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px] origin-left"
        style={{
          background: 'linear-gradient(90deg, #4285F4 0%, #34A853 100%)',
          transform: `scaleX(${progress.toFixed(4)})`,
          willChange: 'transform',
        }}
      />

      {/* Multi-depth parallax ambient canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        {/* Faint blueprint dot grid (0.12x speed) */}
        <div
          className={`absolute -inset-y-48 inset-x-0 ${palette.isDark ? 'dot-grid-dark' : 'dot-grid-light'}`}
          style={{
            opacity: palette.isDark ? 0.55 : 0.6,
            transform: `translate3d(0, ${-ySlow}px, 0)`,
            willChange: 'transform',
          }}
        />

        {/* Blue orb (top-left, 0.12x speed) */}
        <div
          className="absolute -left-32 -top-24 h-[520px] w-[520px] rounded-full blur-3xl"
          style={{
            background: `radial-gradient(circle, ${hexToRgba(palette.accentBlue, orbOpacity * 1.25)} 0%, transparent 70%)`,
            transform: `translate3d(0, ${-ySlow}px, 0)`,
            willChange: 'transform',
          }}
        />

        {/* Emerald orb (mid-right, 0.25x speed) */}
        <div
          className="absolute -right-40 top-[36vh] h-[480px] w-[480px] rounded-full blur-3xl"
          style={{
            background: `radial-gradient(circle, ${hexToRgba(palette.accentGreen, orbOpacity)} 0%, transparent 70%)`,
            transform: `translate3d(0, ${-yMid}px, 0)`,
            willChange: 'transform',
          }}
        />

        {/* Purple orb (lower-left, 0.40x speed) */}
        <div
          className="absolute left-[8%] top-[105vh] h-[440px] w-[440px] rounded-full blur-3xl"
          style={{
            background: `radial-gradient(circle, ${hexToRgba(palette.accentPurple, orbOpacity * 0.9)} 0%, transparent 70%)`,
            transform: `translate3d(0, ${-yFast}px, 0)`,
            willChange: 'transform',
          }}
        />
      </div>
    </>
  );
}

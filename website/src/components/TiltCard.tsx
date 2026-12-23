import React, { useRef, useState } from 'react';
import { hexToRgba, ThemePalette } from '../theme';
import { useCoarsePointer, useReducedMotion, useReveal } from '../hooks/useParallax';

interface TiltCardProps {
  palette: ThemePalette;
  accentHex: string;
  delayMs?: number;
  className?: string;
  children: React.ReactNode;
}

/**
 * Apple-style glass Bento card with subtle 3D mouse tilt, color-matched ambient hover glow,
 * top colored 2px accent bar (echoing the Test desktop app's folder cards), and scroll reveal.
 * Zero CSS variables — strictly explicit HEX/RGBA values.
 */
export function TiltCard({
  palette,
  accentHex,
  delayMs = 0,
  className = '',
  children,
}: TiltCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const coarse = useCoarsePointer();
  const revealed = useReveal(ref, { threshold: 0.12, disabled: reduced });

  const [hovered, setHovered] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });

  const allowTilt = !reduced && !coarse;

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!allowTilt || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    const rx = (0.5 - py) * 6;
    const ry = (px - 0.5) * 6;
    setTilt({ rx, ry, gx: px * 100, gy: py * 100 });
  };

  const onMouseLeave = () => {
    setHovered(false);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
  };

  const transform = !revealed
    ? 'translate3d(0, 26px, 0) scale(0.985)'
    : hovered && allowTilt
      ? `perspective(950px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) translate3d(0, -3px, 0)`
      : 'translate3d(0, 0, 0)';

  return (
    <div
      ref={ref}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
      style={{
        backgroundColor: palette.glassBg,
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderTopWidth: 2,
        borderTopColor: accentHex,
        borderRightColor: hovered ? hexToRgba(accentHex, 0.7) : palette.border,
        borderBottomColor: hovered ? hexToRgba(accentHex, 0.7) : palette.border,
        borderLeftColor: hovered ? hexToRgba(accentHex, 0.7) : palette.border,
        boxShadow: hovered
          ? `0 22px 52px -12px ${hexToRgba(accentHex, palette.isDark ? 0.28 : 0.2)}, ${palette.shadowCard}`
          : palette.shadowCard,
        opacity: revealed ? 1 : 0,
        transform,
        transition: hovered
          ? 'transform 140ms ease-out, border-color 200ms ease-out, box-shadow 220ms ease-out'
          : `opacity 600ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, transform 600ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, border-color 220ms ease-out, box-shadow 220ms ease-out`,
        willChange: 'transform, opacity',
      }}
      className={`relative overflow-hidden rounded-3xl border p-6 sm:p-7 ${className}`}
    >
      {/* Subtle cursor-following radial accent spotlight */}
      {allowTilt && (
        <div
          aria-hidden="true"
          style={{
            opacity: hovered ? 1 : 0,
            background: `radial-gradient(360px circle at ${tilt.gx}% ${tilt.gy}%, ${hexToRgba(
              accentHex,
              palette.isDark ? 0.14 : 0.09
            )}, transparent 70%)`,
            transition: 'opacity 220ms ease-out',
          }}
          className="pointer-events-none absolute inset-0"
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

import { RefObject, useEffect, useState } from 'react';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(pointer: coarse)').matches;
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(pointer: coarse)');
    const onChange = () => setCoarse(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return coarse;
}

export interface ScrollState {
  scrollY: number;
  progress: number;
  scrolled: boolean;
}

/** Single RAF-throttled window scroll tracker for progress bar, navbar frost, and parallax layers. */
export function useScrollState(): ScrollState {
  const [state, setState] = useState<ScrollState>({ scrollY: 0, progress: 0, scrolled: false });

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, scrollY / docH));
      setState((prev) => {
        if (Math.abs(prev.scrollY - scrollY) < 0.5 && Math.abs(prev.progress - progress) < 0.001) {
          return prev;
        }
        return { scrollY, progress, scrolled: scrollY > 24 };
      });
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return state;
}

/** Tracks 0..1 progress as a tall sticky section scrolls through the viewport. */
export function useSectionProgress(ref: RefObject<HTMLElement | null>, disabled = false): number {
  const [progress, setProgress] = useState(disabled ? 1 : 0);

  useEffect(() => {
    if (disabled) {
      setProgress(1);
      return;
    }
    let raf = 0;
    const measure = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const raw = -rect.top / scrollable;
      const clamped = Math.max(0, Math.min(1, raw));
      setProgress((prev) => (Math.abs(prev - clamped) < 0.002 ? prev : clamped));
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [ref, disabled]);

  return progress;
}

/**
 * Spring-damped normalized pointer coordinates in [-1, 1] for Hero mouse parallax.
 * Automatically disabled on coarse touch devices and when prefers-reduced-motion is active.
 */
export function useSpringMouse(disabled = false): { x: number; y: number } {
  const [pos, setPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (disabled) {
      setPos({ x: 0, y: 0 });
      return;
    }

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let raf = 0;

    const tick = () => {
      curX += (targetX - curX) * 0.09;
      curY += (targetY - curY) * 0.09;
      const done = Math.abs(targetX - curX) < 0.0015 && Math.abs(targetY - curY) < 0.0015;
      setPos({ x: curX, y: curY });
      if (!done) {
        raf = window.requestAnimationFrame(tick);
      } else {
        raf = 0;
      }
    };

    const onMove = (e: MouseEvent) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      targetX = (e.clientX / w - 0.5) * 2;
      targetY = (e.clientY / h - 0.5) * 2;
      if (!raf) raf = window.requestAnimationFrame(tick);
    };

    const onLeave = () => {
      targetX = 0;
      targetY = 0;
      if (!raf) raf = window.requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, [disabled]);

  return pos;
}

/** One-shot IntersectionObserver scroll reveal hook (immediately true when reduced motion is preferred). */
export function useReveal(
  ref: RefObject<HTMLElement | null>,
  options: { threshold?: number; disabled?: boolean } = {}
): boolean {
  const { threshold = 0.14, disabled = false } = options;
  const [shown, setShown] = useState(disabled);

  useEffect(() => {
    if (disabled || shown) {
      if (disabled) setShown(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          obs.disconnect();
        }
      },
      { threshold }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref, threshold, disabled, shown]);

  return shown;
}

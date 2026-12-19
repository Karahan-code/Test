/**
 * Subtle, zero-asset, 100% offline Web Audio API sound effects engine.
 * Synthesizes clean low-latency UI feedback with smooth envelopes (never harsh or jarring).
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.4;
  }

  configure({ enabled, volume } = {}) {
    if (typeof enabled === 'boolean') this.enabled = enabled;
    if (typeof volume === 'number' && Number.isFinite(volume)) {
      this.volume = Math.max(0, Math.min(1, volume / 100));
    }
  }

  getContext() {
    if (!this.enabled || this.volume <= 0.001) return null;
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(ctx, { freq, endFreq, start = 0, dur = 0.08, gain = 0.12, type = 'sine', filterHz = null }) {
    const now = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }

    const peak = Math.max(0.0001, gain * this.volume);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(peak, now + Math.min(0.008, dur * 0.2));
    amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    if (filterHz) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(filterHz, now);
      osc.connect(filt);
      filt.connect(amp);
    } else {
      osc.connect(amp);
    }
    amp.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + dur + 0.015);
  }

  /** Soft UI click/tick: sidebar nav, folder expand/collapse, view switcher, modal buttons. */
  playClick() {
    const ctx = this.getContext();
    if (!ctx) return;
    this.tone(ctx, { freq: 680, endFreq: 500, dur: 0.026, gain: 0.09, type: 'triangle', filterHz: 1800 });
  }

  /** Light soft pop/swoosh: question step, hint open, star toggle, option cross-out. */
  playStep() {
    const ctx = this.getContext();
    if (!ctx) return;
    this.tone(ctx, { freq: 380, endFreq: 560, dur: 0.055, gain: 0.11, type: 'sine', filterHz: 2200 });
  }

  /** Gentle warm two-note ascending chime: correct answer. */
  playCorrect() {
    const ctx = this.getContext();
    if (!ctx) return;
    this.tone(ctx, { freq: 523.25, start: 0, dur: 0.13, gain: 0.15, type: 'sine' }); // C5
    this.tone(ctx, { freq: 659.25, start: 0.075, dur: 0.22, gain: 0.16, type: 'sine' }); // E5
  }

  /** Soft muted low double-tap thud: wrong answer (pleasant, never jarring). */
  playWrong() {
    const ctx = this.getContext();
    if (!ctx) return;
    this.tone(ctx, { freq: 210, endFreq: 165, start: 0, dur: 0.075, gain: 0.16, type: 'triangle', filterHz: 600 });
    this.tone(ctx, { freq: 170, endFreq: 135, start: 0.09, dur: 0.095, gain: 0.14, type: 'triangle', filterHz: 520 });
  }

  /** Crisp 3-note ascending completion chord: test finished / background PDF ready. */
  playComplete() {
    const ctx = this.getContext();
    if (!ctx) return;
    this.tone(ctx, { freq: 523.25, start: 0, dur: 0.22, gain: 0.13, type: 'sine' }); // C5
    this.tone(ctx, { freq: 659.25, start: 0.08, dur: 0.25, gain: 0.14, type: 'sine' }); // E5
    this.tone(ctx, { freq: 783.99, start: 0.16, dur: 0.36, gain: 0.15, type: 'sine' }); // G5
  }
}

export const soundEngine = new SoundEngine();
export const playClick = () => soundEngine.playClick();
export const playStep = () => soundEngine.playStep();
export const playCorrect = () => soundEngine.playCorrect();
export const playWrong = () => soundEngine.playWrong();
export const playComplete = () => soundEngine.playComplete();

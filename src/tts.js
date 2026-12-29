/**
 * Offline Text-to-Speech (TTS) Engine using window.speechSynthesis.
 * - Auto-detects Turkish (tr-TR) vs English (en-US) per text.
 * - Picks the best installed OS voice (or user's preferred voiceURI).
 * - Supports sequential reading of stem + options (skipping right-click eliminated options)
 *   with live step highlighting callbacks, pause/resume, stop, and speed control.
 */

import { stripInlineMarkup } from './utils.js';

export const TTS_SPEEDS = [0.75, 0.8, 1, 1.25, 1.5, 1.75];
export const TTS_QUICK_SPEEDS = [0.8, 1, 1.25, 1.5];

export function detectTextLang(text) {
  const s = String(text || '');
  if (
    /[çğıöşüÇĞİÖŞÜ]/.test(s) ||
    /\b(?:aşağıdakilerden|hangisidir|hangileri|doğrudur|yanlıştır|yukarıdaki|olmayan|göre|değildir|olarak|nedir)\b/i.test(s)
  ) {
    return 'tr-TR';
  }
  return 'en-US';
}

export function isTtsSupported() {
  return typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
}

export function getAvailableVoices() {
  if (!isTtsSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

export function pickVoice(langCode, preferredUri = '') {
  const voices = getAvailableVoices();
  if (!voices.length) return null;
  if (preferredUri) {
    const exact = voices.find((v) => v.voiceURI === preferredUri || v.name === preferredUri);
    if (exact) return exact;
  }
  const short = String(langCode || 'en-US').toLowerCase().slice(0, 2);
  const matching = voices.filter((v) => String(v.lang || '').toLowerCase().startsWith(short));
  if (!matching.length) return voices.find((v) => v.default) || voices[0];

  // Prefer natural / online / Microsoft Tolga/Emel/Aria/Guy/Google voices over robotic defaults
  const preferred =
    matching.find((v) => /natural|neural|emel|tolga|yelda|aria|jenny|google/i.test(v.name)) ||
    matching.find((v) => v.default) ||
    matching[0];
  return preferred;
}

class TtsController {
  constructor() {
    this.token = 0;
    this.speaking = false;
    this.paused = false;
    this.activeStep = null; // 'stem' | 'A'..'E' | 'hint' | 'explanation' | null
    this.listeners = new Set();
    this.queue = [];
    this.queueIdx = 0;
    this.currentConfig = { rate: 1, preferredVoiceUri: '' };

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => this.stop());
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.getState());
    return () => this.listeners.delete(fn);
  }

  getState() {
    return {
      speaking: this.speaking,
      paused: this.paused,
      activeStep: this.activeStep,
    };
  }

  emit() {
    const st = this.getState();
    for (const fn of this.listeners) fn(st);
  }

  stop() {
    this.token++;
    this.queue = [];
    this.queueIdx = 0;
    this.speaking = false;
    this.paused = false;
    this.activeStep = null;
    if (isTtsSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    this.emit();
  }

  pause() {
    if (!isTtsSupported() || !this.speaking || this.paused) return;
    try {
      window.speechSynthesis.pause();
      this.paused = true;
      this.emit();
    } catch {
      /* ignore */
    }
  }

  resume() {
    if (!isTtsSupported() || !this.speaking || !this.paused) return;
    try {
      window.speechSynthesis.resume();
      this.paused = false;
      this.emit();
    } catch {
      /* ignore */
    }
  }

  togglePause() {
    if (this.paused) this.resume();
    else this.pause();
  }

  /** Speak a sequence of { step, text, lang } segments cleanly. */
  speakSegments(segments, { rate = 1, preferredVoiceUri = '' } = {}) {
    if (!isTtsSupported()) return false;
    const valid = (segments || []).filter((s) => String(s?.text || '').trim().length > 0);
    if (!valid.length) return false;

    this.stop();
    const myToken = ++this.token;
    this.queue = valid;
    this.queueIdx = 0;
    this.currentConfig = { rate: Math.max(0.5, Math.min(2, Number(rate) || 1)), preferredVoiceUri };
    this.speaking = true;
    this.paused = false;
    this.emit();

    this._runNext(myToken);
    return true;
  }

  /** Update speed live while reading (restarts current segment seamlessly at new speed). */
  setRate(newRate) {
    const rate = Math.max(0.5, Math.min(2, Number(newRate) || 1));
    this.currentConfig.rate = rate;
    if (!this.speaking || !this.queue.length) return;
    const myToken = ++this.token;
    this.paused = false;
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
    this._runNext(myToken);
  }

  _runNext(myToken) {
    if (myToken !== this.token) return;
    if (this.queueIdx >= this.queue.length) {
      this.speaking = false;
      this.paused = false;
      this.activeStep = null;
      this.emit();
      return;
    }

    const seg = this.queue[this.queueIdx];
    this.activeStep = seg.step;
    this.emit();

    const utt = new window.SpeechSynthesisUtterance(String(seg.text));
    const langCode = seg.lang || detectTextLang(seg.text);
    utt.lang = langCode;
    utt.rate = this.currentConfig.rate;
    const voice = pickVoice(langCode, this.currentConfig.preferredVoiceUri);
    if (voice) utt.voice = voice;

    utt.onend = () => {
      if (myToken !== this.token) return;
      this.queueIdx++;
      this._runNext(myToken);
    };
    utt.onerror = () => {
      if (myToken !== this.token) return;
      this.speaking = false;
      this.paused = false;
      this.activeStep = null;
      this.emit();
    };

    try {
      window.speechSynthesis.speak(utt);
    } catch {
      this.stop();
    }
  }

  /** Convenience helper: read a full quiz question (stem + non-eliminated options). */
  speakQuestion(question, { readOptions = true, eliminated = {}, rate = 1, preferredVoiceUri = '' } = {}) {
    if (!question) return false;
    const strippedStem = stripInlineMarkup(question.text);
    const langCode = detectTextLang(strippedStem);
    const isTr = langCode.startsWith('tr');
    const cleanStem = strippedStem
      .replace(/\n+/g, '. ')
      .replace(/•\s*/g, '')
      .replace(/_{3,}|-{3,}/g, isTr ? ' boşluk ' : ' blank ')
      .trim();

    const segments = [{ step: 'stem', text: cleanStem, lang: langCode }];

    if (readOptions && Array.isArray(question.options)) {
      for (const o of question.options) {
        if (eliminated?.[o.key]) continue;
        const optTxt = stripInlineMarkup(o.text).trim();
        if (!optTxt) continue;
        const prefix = isTr ? `${o.key} şıkkı: ` : `Option ${o.key}: `;
        segments.push({ step: o.key, text: prefix + optTxt, lang: langCode });
      }
    }

    return this.speakSegments(segments, { rate, preferredVoiceUri });
  }

  /** Speak a single hint or explanation snippet cleanly. */
  speakSnippet(step, text, { rate = 1, preferredVoiceUri = '' } = {}) {
    const clean = stripInlineMarkup(text).trim();
    if (!clean) return false;
    return this.speakSegments([{ step, text: clean, lang: detectTextLang(clean) }], { rate, preferredVoiceUri });
  }
}

export const ttsEngine = new TtsController();

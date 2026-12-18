'use strict';
/**
 * Offline PDF text -> quiz question parser.
 * Handles numbered questions (1., 2) ...), options (A) B. (C) ...) and answer keys
 * ("Answers: 1-A 2-B", "1. C", "Cevap Anahtarı", or a trailing block of pairs).
 */

const PAIR_SRC = '(\\d{1,3})\\s*[-.):=\\u2013]?\\s*\\(?([A-Ea-e])\\)?(?![A-Za-z\\u00C0-\\u024F])';
const KEY_HEADER =
  /^\s*(?:answer\s*key|answers?|correct\s*answers?|solutions?|cevap\s*anahtar[ıi]|cevaplar|do[ğg]ru\s*cevaplar|yan[ıi]t\s*anahtar[ıi]|yan[ıi]tlar)\s*[:\-]?\s*(.*)$/i;
const LETTERS = ['A', 'B', 'C', 'D', 'E'];

function normalizeText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b\ufeff]/g, '')
    .split('\n')
    .filter((ln) => !/^\s*(?:page|sayfa)\s+\d+(?:\s*(?:\/|of|\/)\s*\d+)?\s*$/i.test(ln))
    .filter((ln) => !/^\s*-\s*\d+\s*-\s*$/.test(ln))
    .join('\n');
}

function parsePairs(text) {
  const map = {};
  const re = new RegExp(PAIR_SRC, 'g');
  let m;
  while ((m = re.exec(text))) {
    const n = parseInt(m[1], 10);
    if (!(n in map)) map[n] = m[2].toUpperCase();
  }
  return map;
}

function countPairs(text) {
  return Object.keys(parsePairs(text)).length;
}

/** Splits the answer key (if any) from the end of the document. */
function extractAnswerKey(text) {
  const lines = text.split('\n');

  // 1) explicit header (last one wins) followed by >=3 pairs
  for (let i = lines.length - 1; i >= 0; i--) {
    const h = lines[i].match(KEY_HEADER);
    if (!h) continue;
    const keyText = [h[1] || '', ...lines.slice(i + 1)].join('\n');
    if (countPairs(keyText) >= 1) {
      return { body: lines.slice(0, i).join('\n'), key: parsePairs(keyText), hasKey: true };
    }
  }

  // 2) trailing block made only of "N-X" pairs
  const onlyPairs = new RegExp(PAIR_SRC, 'g');
  let start = lines.length;
  for (let i = lines.length - 1; i >= 0; i--) {
    const ln = lines[i].trim();
    if (!ln) continue;
    const rest = ln.replace(onlyPairs, '').replace(/[\s,;|]/g, '');
    if (rest === '' && new RegExp(PAIR_SRC).test(ln)) start = i;
    else break;
  }
  if (start < lines.length) {
    const keyText = lines.slice(start).join('\n');
    if (countPairs(keyText) >= 3) {
      return { body: lines.slice(0, start).join('\n'), key: parsePairs(keyText), hasKey: true };
    }
  }
  return { body: text, key: {}, hasKey: false };
}

function splitQuestions(body) {
  const lines = body.split('\n');
  const cands = [];
  const re = /^\s*(?:(?:q|soru|question)\s*)?(\d{1,3})\s*(?:[.):]|-(?=\s*\S{2,}))(?!\d)\s*(.*)$/i;
  lines.forEach((ln, i) => {
    const m = ln.match(re);
    if (m) cands.push({ i, num: parseInt(m[1], 10), rest: m[2] });
  });

  let accepted = [];
  let expected = cands.length && !cands.some((c) => c.num === 1) ? cands[0].num : 1;
  for (const c of cands) {
    if (c.num === expected) {
      accepted.push(c);
      expected++;
    }
  }
  if (accepted.length < 2 && cands.length >= 2) accepted = cands;

  return accepted.map((c, idx) => {
    const end = idx + 1 < accepted.length ? accepted[idx + 1].i : lines.length;
    const block = [c.rest, ...lines.slice(c.i + 1, end)].join('\n');
    return { number: c.num, block };
  });
}

const OPT_RE_SRC = '(^|\\s)(?:\\(([A-Ea-e])\\)|([A-Ea-e])[.)])\\s*(?=\\S)';

function parseBlock(raw) {
  let text = raw.replace(/[ \t]+/g, ' ');
  let correct = null;
  text = text.replace(
    /^\s*(?:answer|ans|correct\s*answer|cevap|do[ğg]ru\s*cevap|do[ğg]ru\s*yan[ıi]t|yan[ıi]t)\s*[:\-]\s*\(?([A-Ea-e])\)?\s*\.?\s*$/gim,
    (m, l) => {
      correct = l.toUpperCase();
      return '';
    }
  );

  const markers = [];
  const re = new RegExp(OPT_RE_SRC, 'gm');
  let m;
  while ((m = re.exec(text))) {
    const letter = (m[2] || m[3]).toUpperCase();
    markers.push({ letter, start: m.index + m[1].length, end: re.lastIndex });
  }

  // find longest sequential chain A,B,C,... (first A wins ties)
  let best = [];
  markers.forEach((mk, i) => {
    if (mk.letter !== 'A') return;
    const chain = [mk];
    let next = 1;
    for (let j = i + 1; j < markers.length && next < LETTERS.length; j++) {
      if (markers[j].letter === LETTERS[next]) {
        chain.push(markers[j]);
        next++;
      }
    }
    if (chain.length > best.length) best = chain;
  });

  const clean = (s) => s.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (best.length < 2) {
    return { text: clean(text), options: [], correct };
  }
  const stem = clean(text.slice(0, best[0].start));
  const options = best.map((mk, k) => ({
    key: mk.letter,
    text: clean(text.slice(mk.end, k + 1 < best.length ? best[k + 1].start : text.length)),
    explanation: '',
  }));
  return { text: stem, options, correct };
}

function parseText(rawText) {
  const text = normalizeText(rawText);
  const { body, key, hasKey } = extractAnswerKey(text);
  const blocks = splitQuestions(body);
  const warnings = [];
  const questions = blocks.map((b) => {
    const p = parseBlock(b.block);
    let correct = key[b.number] || p.correct || null;
    if (correct && !p.options.some((o) => o.key === correct)) correct = null;
    return {
      number: b.number,
      text: p.text,
      options: p.options,
      correct,
      hint: '',
      explanation: '',
    };
  });

  const noOpts = questions.filter((q) => q.options.length < 2).length;
  const noKey = questions.filter((q) => !q.correct).length;
  if (!questions.length) warnings.push('no_questions');
  if (noOpts) warnings.push({ code: 'no_options', n: noOpts });
  if (questions.length && !hasKey && noKey) warnings.push({ code: 'no_key', n: noKey });
  else if (noKey) warnings.push({ code: 'missing_correct', n: noKey });
  return { questions, warnings, hasKey };
}

/** Turns the text items of one page into lines of text (handles simple two-column layouts). */
function pageToText(items, pageWidth) {
  const its = items
    .filter((it) => typeof it.str === 'string' && it.str.trim() !== '')
    .map((it) => ({
      str: it.str,
      x: it.transform[4],
      y: it.transform[5],
      w: it.width || 0,
      h: Math.abs(it.transform[3]) || it.height || 10,
    }));
  if (!its.length) return '';

  // --- detect a central gutter (two-column pages)
  let gutter = null;
  const narrow = its.filter((i) => i.w < pageWidth * 0.55);
  if (narrow.length > 12) {
    const lo = pageWidth * 0.38;
    const hi = pageWidth * 0.62;
    const step = pageWidth / 200;
    let bestStart = null;
    let bestLen = 0;
    let curStart = null;
    for (let x = lo; x <= hi; x += step) {
      const crossed = narrow.some((i) => i.x <= x && i.x + i.w >= x);
      if (!crossed) {
        if (curStart === null) curStart = x;
        if (x - curStart > bestLen) {
          bestLen = x - curStart;
          bestStart = curStart;
        }
      } else curStart = null;
    }
    if (bestStart !== null && bestLen >= pageWidth * 0.015) {
      const g = bestStart + bestLen / 2;
      const left = narrow.filter((i) => i.x + i.w <= g).length;
      const right = narrow.filter((i) => i.x >= g).length;
      if (left > narrow.length * 0.25 && right > narrow.length * 0.25) gutter = g;
    }
  }

  const buildLines = (list) => {
    const sorted = [...list].sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of sorted) {
      const line = lines.find((l) => Math.abs(l.y - it.y) <= Math.max(2, it.h * 0.4));
      if (line) line.items.push(it);
      else lines.push({ y: it.y, items: [it] });
    }
    return lines
      .sort((a, b) => b.y - a.y)
      .map((l) => {
        l.items.sort((a, b) => a.x - b.x);
        let s = '';
        let prevEnd = null;
        for (const it of l.items) {
          if (prevEnd !== null) {
            const gap = it.x - prevEnd;
            if (gap > it.h * 0.15 && !s.endsWith(' ') && !it.str.startsWith(' ')) s += ' ';
          }
          s += it.str;
          prevEnd = it.x + it.w;
        }
        return s.replace(/\s+$/g, '');
      })
      .join('\n');
  };

  if (gutter === null) return buildLines(its);
  const leftItems = its.filter((i) => i.x + i.w / 2 < gutter || (i.x < gutter && i.x + i.w > gutter));
  const rightItems = its.filter((i) => !leftItems.includes(i));
  return buildLines(leftItems) + '\n' + buildLines(rightItems);
}

let pdfjsPromise = null;
async function loadPdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

async function parsePdfBuffer(buffer) {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
  const pages = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const width = page.view[2] - page.view[0];
      pages.push(pageToText(content.items, width));
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return pages.join('\n');
}

module.exports = { parseText, parsePdfBuffer, extractAnswerKey, normalizeText };

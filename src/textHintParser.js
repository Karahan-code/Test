/**
 * Forgiving Manual Text Importer parser for hints & per-option explanations (TR & EN).
 * Supports numbered headers (1., 2., Soru 1:, Question 1:, 1) with optional ** / ### Markdown),
 * fuzzy stem fallback, and multi-line Hint / General Explanation / A)-E) option explanations.
 */

import { stripInlineMarkup } from './utils.js';

const BLOCK_HEADER_RE =
  /^\s*(?:[#>*_\s]*)(?:(?:soru|question|q)\s*)?(\d{1,3})\s*(?:[.):]|-(?=\s+\S))\s*(?:\*{1,2})?\s*(.*)$/i;

const HINT_RE =
  /^\s*(?:[-•*>\s]*)(?:\*{1,2})?(?:ipucu|[iİ]pucu|hint|clue)(?:\*{1,2})?\s*[:\-]\s*(?:\*{1,2})?\s*(.*)$/i;

const EXPL_RE =
  /^\s*(?:[-•*>\s]*)(?:\*{1,2})?(?:genel\s+a[çc][ıi]klama|a[çc][ıi]klama|general\s+explanation|explanation|çözüm|cozum|solution)(?:\*{1,2})?\s*[:\-]\s*(?:\*{1,2})?\s*(.*)$/i;

const OPTS_HEADER_RE =
  /^\s*(?:[-•*>\s]*)(?:\*{1,2})?(?:[şs][ıi]klar[ıi]n\s+nedeni|[şs][ıi]k\s+a[çc][ıi]klamalar[ıi]|se[çc]enek\s+a[çc][ıi]klamalar[ıi]|se[çc]enekler|option\s+explanations?|options|choices|why)(?:\*{1,2})?\s*[:\-]?\s*$/i;

const OPT_LINE_RE =
  /^\s*(?:[-•*>\s]*)(?:\*{1,2})?(?:\(([A-Ea-e])\)|([A-Ea-e])\s*[.):\-])(?:\*{1,2})?\s+(.*)$/;

function stripMdEdges(s) {
  return String(s || '')
    .replace(/^\*{1,2}\s*/, '')
    .replace(/\s*\*{1,2}$/, '')
    .trim();
}

function tokenize(s) {
  return new Set(
    stripInlineMarkup(s)
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^a-z0-9çğıöşü\s]/gi, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function jaccard(aSet, bSet) {
  if (!aSet.size || !bSet.size) return 0;
  let inter = 0;
  for (const w of aSet) {
    if (bSet.has(w)) inter++;
  }
  return inter / (aSet.size + bSet.size - inter);
}

/**
 * Parses pasted structured hint/explanation text and maps blocks onto `targetQuestions`.
 */
export function parseManualHintText(rawText, targetQuestions = []) {
  const cleaned = String(rawText || '')
    .normalize('NFC')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');

  const lines = cleaned.split('\n');
  const blocks = [];
  let cur = null;
  let activeField = null; // 'stem' | 'hint' | 'explanation' | 'opt:A'..'opt:E'

  const flushBlock = () => {
    if (!cur) return;
    cur.stem = cur.stem.trim();
    cur.hint = cur.hint.trim();
    cur.explanation = cur.explanation.trim();
    for (const k of Object.keys(cur.options)) {
      cur.options[k] = cur.options[k].trim();
    }
    if (cur.hint || cur.explanation || Object.keys(cur.options).length > 0) {
      blocks.push(cur);
    }
    cur = null;
    activeField = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      // Blank line ends header-stem accumulation cleanly
      if (activeField === 'stem') activeField = null;
      continue;
    }

    // Check section labels BEFORE numbered header so e.g. "İpucu: 1. ..." isn't misread as block 1
    const mHint = trimmed.match(HINT_RE);
    if (mHint && cur) {
      const val = stripMdEdges(mHint[1]);
      cur.hint = cur.hint ? `${cur.hint} ${val}` : val;
      activeField = 'hint';
      continue;
    }

    const mExpl = trimmed.match(EXPL_RE);
    if (mExpl && cur) {
      const val = stripMdEdges(mExpl[1]);
      cur.explanation = cur.explanation ? `${cur.explanation} ${val}` : val;
      activeField = 'explanation';
      continue;
    }

    if (OPTS_HEADER_RE.test(trimmed) && cur) {
      activeField = 'opts';
      continue;
    }

    const mOpt = trimmed.match(OPT_LINE_RE);
    if (mOpt && cur) {
      const letter = (mOpt[1] || mOpt[2]).toUpperCase();
      const val = stripMdEdges(mOpt[3]);
      cur.options[letter] = cur.options[letter] ? `${cur.options[letter]} ${val}` : val;
      activeField = `opt:${letter}`;
      continue;
    }

    // Check numbered question block header
    const mHeader = trimmed.match(BLOCK_HEADER_RE);
    if (mHeader) {
      const num = parseInt(mHeader[1], 10);
      if (num >= 1 && num <= 500) {
        // Avoid falsely splitting on sub-numbered items inside a hint/explanation unless a fresh block is expected
        const isFirstOrNext = !cur || cur.hint || cur.explanation || Object.keys(cur.options).length > 0 || num === cur.number + 1;
        if (isFirstOrNext) {
          flushBlock();
          cur = {
            number: num,
            stem: stripMdEdges(mHeader[2]),
            hint: '',
            explanation: '',
            options: {},
          };
          activeField = 'stem';
          continue;
        }
      }
    }

    // Multi-line continuation of currently active field
    if (cur && activeField) {
      const piece = stripMdEdges(trimmed);
      if (activeField === 'hint') cur.hint = cur.hint ? `${cur.hint} ${piece}` : piece;
      else if (activeField === 'explanation') cur.explanation = cur.explanation ? `${cur.explanation} ${piece}` : piece;
      else if (activeField.startsWith('opt:')) {
        const letter = activeField.slice(4);
        cur.options[letter] = cur.options[letter] ? `${cur.options[letter]} ${piece}` : piece;
      } else if (activeField === 'stem') {
        cur.stem = cur.stem ? `${cur.stem} ${piece}` : piece;
      }
    }
  }
  flushBlock();

  // Match parsed blocks onto targetQuestions (primary: 1-based number; fallback: fuzzy stem similarity)
  const qTokens = targetQuestions.map((q) => tokenize(q.text));
  const usedTargetIdx = new Set();
  const matched = [];
  const unmatchedBlocks = [];

  for (const blk of blocks) {
    let targetIdx = -1;
    // Primary match by 1-based index
    const directIdx = blk.number - 1;
    if (directIdx >= 0 && directIdx < targetQuestions.length && !usedTargetIdx.has(directIdx)) {
      targetIdx = directIdx;
    } else {
      // Secondary: match explicit q.number if present
      const byQNum = targetQuestions.findIndex((q, idx) => q.number === blk.number && !usedTargetIdx.has(idx));
      if (byQNum >= 0) targetIdx = byQNum;
    }

    // Fuzzy stem fallback if number didn't land
    if (targetIdx < 0 && blk.stem) {
      const bTok = tokenize(blk.stem);
      let bestScore = 0.35;
      for (let idx = 0; idx < targetQuestions.length; idx++) {
        if (usedTargetIdx.has(idx)) continue;
        const sc = jaccard(bTok, qTokens[idx]);
        if (sc > bestScore) {
          bestScore = sc;
          targetIdx = idx;
        }
      }
    }

    if (targetIdx >= 0) {
      usedTargetIdx.add(targetIdx);
      const q = targetQuestions[targetIdx];
      matched.push({
        targetIdx,
        id: q.id,
        number: blk.number,
        hint: blk.hint,
        explanation: blk.explanation,
        options: blk.options,
      });
    } else {
      unmatchedBlocks.push(blk);
    }
  }

  let hintsCount = 0;
  let explanationsCount = 0;
  let optionExplanationsCount = 0;
  for (const m of matched) {
    if (m.hint) hintsCount++;
    if (m.explanation) explanationsCount++;
    optionExplanationsCount += Object.values(m.options || {}).filter(Boolean).length;
  }

  return {
    blocks,
    matched,
    unmatchedBlocks,
    matchedCount: matched.length,
    totalQuestions: targetQuestions.length,
    hintsCount,
    explanationsCount,
    optionExplanationsCount,
  };
}

/**
 * Generates a copy-paste prompt template containing the test's numbered questions & exact output format
 * so users can generate hints in any external web AI for free and paste the result right back.
 */
export function buildManualPromptTemplate(questions, lang = 'tr') {
  const isTr = lang === 'tr';
  const header = isTr
    ? `Aşağıdaki çoktan seçmeli soruların her biri için kısa bir ipucu (cevabı doğrudan vermeyen), genel açıklama ve her şık için (A-E) neden doğru veya yanlış olduğunu açıklayan kısa bir neden yaz.

Çıktıyı TAM OLARAK şu biçimde ver (her soru için):
1. [Soru özeti]

İpucu: ...
Genel Açıklama: ...
Şıkların Nedeni:
A) Yanlış: ...
B) Doğru: ...
C) Yanlış: ...
D) Yanlış: ...
E) Yanlış: ...

SORULAR:
`
    : `For each multiple-choice question below, write a short non-spoiling hint, a concise general explanation, and a short reason why each option (A–E) is right or wrong.

Use THIS EXACT output format for every question:
1. [Short question summary]

Hint: ...
General Explanation: ...
Option Explanations:
A) Wrong: ...
B) Correct: ...
C) Wrong: ...
D) Wrong: ...
E) Wrong: ...

QUESTIONS:
`;

  const body = (questions || [])
    .map((q, idx) => {
      const opts = (q.options || []).map((o) => `${o.key}) ${stripInlineMarkup(o.text)}`).join('\n');
      const ans = q.correct ? (isTr ? `\nDoğru Cevap: ${q.correct}` : `\nCorrect Answer: ${q.correct}`) : '';
      return `${idx + 1}. ${stripInlineMarkup(q.text)}\n${opts}${ans}`;
    })
    .join('\n\n');

  return header + body;
}

/**
 * Bidirectional Serializer:
 * Serializes existing hints, general explanations, and per-option explanations into clean editable text
 * so users can view, typo-fix, or replace existing hint blocks cleanly.
 */
export function serializeHintsToText(questions = [], lang = 'tr') {
  const isTr = lang === 'tr';
  const hintLbl = isTr ? 'İpucu' : 'Hint';
  const explLbl = isTr ? 'Genel Açıklama' : 'General Explanation';
  const optsLbl = isTr ? 'Şıkların Nedeni' : 'Option Explanations';

  return (questions || [])
    .map((q, idx) => {
      const stemFirst = stripInlineMarkup(q.text)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
      const lines = [`${idx + 1}. ${stemFirst}`];
      lines.push('');
      lines.push(`${hintLbl}: ${String(q.hint || '').trim()}`);
      lines.push(`${explLbl}: ${String(q.explanation || '').trim()}`);
      lines.push(`${optsLbl}:`);
      for (const o of q.options || []) {
        lines.push(`${o.key}) ${String(o.explanation || '').trim()}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

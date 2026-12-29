/**
 * Turkish-aware Global Search across Folders, Tests, and Question Content
 * (stems, option texts, hints, explanations, and personal user notes).
 */
import { DEFAULT_FOLDER_COLOR, getFolderAncestors, stripInlineMarkup } from './utils.js';

/** Turkish-aware lowercase normalization (İ->i, I->ı, Ş->ş, Ğ->ğ, Ü->ü, Ö->ö, Ç->ç). */
export function trLower(str) {
  return String(str || '')
    .normalize('NFC')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR');
}

/** Accent/diacritic folded version so ASCII "iys" matches "İYS", "lozan" matches "Lozan", "suleyman" matches "Süleyman". */
export function foldTurkish(str) {
  return trLower(str)
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

/**
 * Finds the match index in original text supporting both Turkish-lower and diacritic-folded matching.
 * Returns { start, length } in the NFC-normalized original string, or null if not matched.
 */
export function findMatchSpan(rawText, rawQuery) {
  const src = stripInlineMarkup(rawText).normalize('NFC');
  const qRaw = String(rawQuery || '').trim();
  if (!src || !qRaw) return null;

  const srcTr = trLower(src);
  const qTr = trLower(qRaw);
  let idx = srcTr.indexOf(qTr);
  if (idx >= 0) return { start: idx, length: qTr.length };

  const srcFold = foldTurkish(src);
  const qFold = foldTurkish(qRaw);
  idx = srcFold.indexOf(qFold);
  if (idx >= 0) return { start: idx, length: qFold.length };

  return null;
}

/** Extracts a concise snippet centered around the match span for search previews. */
export function buildHighlightSnippet(rawText, rawQuery, maxLen = 150) {
  const src = stripInlineMarkup(rawText).normalize('NFC').replace(/\s+/g, ' ').trim();
  const span = findMatchSpan(src, rawQuery);
  if (!span) {
    return {
      before: src.slice(0, maxLen) + (src.length > maxLen ? '…' : ''),
      match: '',
      after: '',
    };
  }
  const pad = Math.floor((maxLen - span.length) / 2);
  let sliceStart = Math.max(0, span.start - pad);
  let sliceEnd = Math.min(src.length, span.start + span.length + pad);
  if (sliceStart > 0) {
    const sp = src.indexOf(' ', sliceStart);
    if (sp > 0 && sp < span.start) sliceStart = sp + 1;
  }
  if (sliceEnd < src.length) {
    const sp = src.lastIndexOf(' ', sliceEnd);
    if (sp > span.start + span.length) sliceEnd = sp;
  }
  const prefix = sliceStart > 0 ? '…' : '';
  const suffix = sliceEnd < src.length ? '…' : '';
  return {
    before: prefix + src.slice(sliceStart, span.start),
    match: src.slice(span.start, span.start + span.length),
    after: src.slice(span.start + span.length, sliceEnd) + suffix,
  };
}

/**
 * Executes an instant global search across db.folders, db.tests, and every question's
 * stem, options, hint, general explanation, option explanations, and userNote.
 */
export function runGlobalSearch(db, query, { maxQuestions = 80 } = {}) {
  const q = String(query || '').trim();
  if (!q || !db) return { folders: [], tests: [], questions: [] };

  const folderResults = [];
  for (const f of db.folders || []) {
    if (findMatchSpan(f.name, q)) {
      const chain = getFolderAncestors(db.folders, f.id);
      folderResults.push({
        folder: f,
        path: chain.map((a) => a.name).join(' › '),
        color: f.color || DEFAULT_FOLDER_COLOR,
      });
    }
  }

  const testResults = [];
  const questionResults = [];

  for (const tst of db.tests || []) {
    const chain = tst.folderId ? getFolderAncestors(db.folders || [], tst.folderId) : [];
    const folderPath = chain.map((a) => a.name).join(' › ');
    const folderColor = chain[0]?.color || chain[chain.length - 1]?.color || DEFAULT_FOLDER_COLOR;

    if (findMatchSpan(tst.name, q)) {
      testResults.push({ test: tst, folderPath, folderColor });
    }

    if (questionResults.length < maxQuestions) {
      const qs = tst.questions || [];
      for (let i = 0; i < qs.length; i++) {
        if (questionResults.length >= maxQuestions) break;
        const qq = qs[i];
        let matchedField = null;
        let matchedSource = '';

        if (findMatchSpan(qq.text, q)) {
          matchedField = 'stem';
          matchedSource = qq.text;
        } else if (qq.options?.some((o) => findMatchSpan(o.text, q))) {
          const hit = qq.options.find((o) => findMatchSpan(o.text, q));
          matchedField = 'option';
          matchedSource = `${hit.key}) ${hit.text}`;
        } else if (findMatchSpan(qq.userNote, q)) {
          matchedField = 'note';
          matchedSource = qq.userNote;
        } else if (findMatchSpan(qq.hint, q)) {
          matchedField = 'hint';
          matchedSource = qq.hint;
        } else if (findMatchSpan(qq.explanation, q)) {
          matchedField = 'explanation';
          matchedSource = qq.explanation;
        } else if (qq.options?.some((o) => findMatchSpan(o.explanation, q))) {
          const hit = qq.options.find((o) => findMatchSpan(o.explanation, q));
          matchedField = 'explanation';
          matchedSource = `${hit.key}) ${hit.explanation}`;
        }

        if (matchedField) {
          questionResults.push({
            test: tst,
            question: qq,
            questionIndex: i,
            folderPath,
            folderColor,
            matchedField,
            snippet: buildHighlightSnippet(matchedSource, q, 150),
            stemSnippet: matchedField === 'stem' ? buildHighlightSnippet(qq.text, q, 160) : null,
          });
        }
      }
    }
  }

  return { folders: folderResults, tests: testResults, questions: questionResults };
}

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

/** Strips ONLY safe inline formatting tags (<u>, </u>, <b>, </b>) while keeping text intact. */
export function stripInlineMarkup(text) {
  return String(text || '').replace(/<\/?(?:u|b)>/gi, '');
}

/** 4-step Question Font Size preset map (explicit pixel classes for Quiz, Focus, Flashcards). */
export const QUIZ_FONT_STEPS = ['sm', 'md', 'lg', 'xl'];

export const QUIZ_FONT_STYLES = {
  sm: {
    label: '15px',
    stemCls: 'text-[15px] leading-relaxed',
    stemItemCls: 'text-[14px] leading-relaxed',
    optionCls: 'text-[13.5px] leading-snug',
    flashCls: 'text-[15px] leading-relaxed',
  },
  md: {
    label: '17px',
    stemCls: 'text-[17px] leading-relaxed',
    stemItemCls: 'text-[15.5px] leading-relaxed',
    optionCls: 'text-[15px] leading-snug',
    flashCls: 'text-[17px] leading-relaxed',
  },
  lg: {
    label: '19px',
    stemCls: 'text-[19px] leading-relaxed',
    stemItemCls: 'text-[17px] leading-relaxed',
    optionCls: 'text-[16.5px] leading-snug',
    flashCls: 'text-[19px] leading-relaxed',
  },
  xl: {
    label: '22px',
    stemCls: 'text-[22px] leading-relaxed',
    stemItemCls: 'text-[19px] leading-relaxed',
    optionCls: 'text-[18.5px] leading-snug',
    flashCls: 'text-[21px] leading-relaxed',
  },
};

export function getQuizFontStyle(step) {
  return QUIZ_FONT_STYLES[step] || QUIZ_FONT_STYLES.md;
}

/**
 * Deterministic option shuffle returning both the shuffled question AND a 1:1 permutation map
 * (`origIdxByNewIdx`) so resuming an in-progress session restores the exact same option order.
 */
export function applyOptionOrder(question, origIdxByNewIdx) {
  if (!question?.options?.length || question.isCancelled || !Array.isArray(origIdxByNewIdx)) return question;
  if (origIdxByNewIdx.length !== question.options.length) return question;
  const origImages = question.optionImages || {};
  let nextCorrect = null;
  const nextImages = {};
  const options = origIdxByNewIdx.map((origIdx, newIdx) => {
    const o = question.options[origIdx] || { key: LETTERS[newIdx], text: '', explanation: '' };
    const key = LETTERS[newIdx] || String.fromCharCode(65 + newIdx);
    if (o.key === question.correct) nextCorrect = key;
    const img = origImages[origIdx] || origImages[String(origIdx)] || '';
    if (img) nextImages[newIdx] = img;
    return { key, text: o.text, explanation: o.explanation || '' };
  });
  return { ...question, options, optionImages: nextImages, correct: nextCorrect };
}

/**
 * Smart Batch PDF Auto-Router:
 * Turkish-normalizes PDF filenames against existing course root folders and exam-period subfolders
 * (Vize / Ara Sınav, Final / Dönem Sonu, Yaz Okulu, Bütünleme / Tek Ders).
 */
export function routeBatchPdfFiles(fileNames = [], folders = [], defaultFolderId = null) {
  const norm = (str) =>
    String(str || '')
      .normalize('NFC')
      .replace(/İ/g, 'i')
      .replace(/I/g, 'ı')
      .toLocaleLowerCase('tr-TR')
      .replace(/ı/g, 'i')
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const EXAM_SLOTS = [
    { key: 'vize', aliases: ['vize', 'ara sinav', 'arasinav', 'guz ara', 'bahar ara', 'ara', 'midterm'] },
    { key: 'final', aliases: ['final', 'donem sonu', 'donemsonu', 'guz donem sonu', 'bahar donem sonu'] },
    { key: 'yaz', aliases: ['yaz okulu', 'yazokulu', 'yaz', 'summer'] },
    { key: 'butunleme', aliases: ['butunleme', 'tek ders', 'tekders', 'makeup', 'resit'] },
  ];

  const detectSlot = (n) => {
    for (const slot of EXAM_SLOTS) {
      if (slot.aliases.some((a) => n.includes(a))) return slot.key;
    }
    return null;
  };

  const roots = (folders || []).filter((f) => !f.parentId && !f.isDefault);
  const childrenByParent = new Map();
  for (const f of folders || []) {
    if (!f.parentId) continue;
    const arr = childrenByParent.get(f.parentId) || [];
    arr.push(f);
    childrenByParent.set(f.parentId, arr);
  }

  return fileNames.map((fileName) => {
    const base = String(fileName || '').replace(/\.pdf$/i, '');
    const nf = norm(base);
    const fTokens = new Set(nf.split(' ').filter((w) => w.length >= 2));

    let bestRoot = null;
    let bestScore = 0;
    for (const r of roots) {
      const nr = norm(r.name);
      if (!nr) continue;
      let sc = 0;
      if (nf.includes(nr) && nr.length >= 3) {
        sc = 100 + nr.length;
      } else {
        const rTokens = nr.split(' ').filter((w) => w.length >= 2);
        let hits = 0;
        for (const rt of rTokens) {
          if (fTokens.has(rt) || (rt.length >= 4 && nf.includes(rt))) hits++;
        }
        // Check initials acronym (e.g., "İçerik Yönetim Sistemi" -> "iys")
        const initials = nr
          .split(' ')
          .filter(Boolean)
          .map((w) => w[0])
          .join('');
        if (initials.length >= 2 && fTokens.has(initials)) {
          sc = Math.max(sc, 85 + initials.length);
        }
        if (rTokens.length > 0 && hits > 0) {
          const ratio = hits / rTokens.length;
          if (ratio >= 0.5 || hits >= 2) sc = Math.max(sc, Math.round(ratio * 80) + hits * 10);
        }
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestRoot = r;
      }
    }

    const slot = detectSlot(nf);
    let targetFolderId = defaultFolderId || null;
    let matchedLabel = '';
    let confidence = 'none';

    if (bestRoot) {
      targetFolderId = bestRoot.id;
      matchedLabel = bestRoot.name;
      confidence = bestScore >= 85 ? 'high' : 'medium';

      if (slot) {
        const subs = childrenByParent.get(bestRoot.id) || [];
        const matchSub = subs.find((s) => detectSlot(norm(s.name)) === slot);
        if (matchSub) {
          targetFolderId = matchSub.id;
          matchedLabel = `${bestRoot.name} › ${matchSub.name}`;
          confidence = 'high';
        }
      }
    } else if (slot && defaultFolderId) {
      // Check if defaultFolderId itself has a matching exam subfolder
      const subs = childrenByParent.get(defaultFolderId) || [];
      const matchSub = subs.find((s) => detectSlot(norm(s.name)) === slot);
      if (matchSub) {
        targetFolderId = matchSub.id;
        matchedLabel = matchSub.name;
        confidence = 'medium';
      }
    }

    return {
      fileName,
      targetFolderId,
      matchedLabel,
      slot,
      confidence,
    };
  });
}

export const DEFAULT_FOLDER_COLOR = '#4285F4';

export const FOLDER_COLORS = [
  { hex: '#4285F4', nameEn: 'Blue', nameTr: 'Mavi' },
  { hex: '#34A853', nameEn: 'Emerald', nameTr: 'Zümrüt' },
  { hex: '#F59E0B', nameEn: 'Amber', nameTr: 'Kehribar' },
  { hex: '#EA4335', nameEn: 'Rose', nameTr: 'Kırmızı' },
  { hex: '#A855F7', nameEn: 'Purple', nameTr: 'Mor' },
  { hex: '#06B6D4', nameEn: 'Cyan', nameTr: 'Camgöbeği' },
  { hex: '#EC4899', nameEn: 'Pink', nameTr: 'Pembe' },
  { hex: '#6366F1', nameEn: 'Indigo', nameTr: 'Çivit' },
  { hex: '#14B8A6', nameEn: 'Teal', nameTr: 'Turkuaz' },
  { hex: '#64748B', nameEn: 'Slate', nameTr: 'Arduvaz' },
];

/** Converts explicit #RRGGBB HEX string to rgba(r, g, b, alpha) — zero CSS variables. */
export function hexToRgba(hex, alpha = 1) {
  const clean = typeof hex === 'string' ? hex.trim() : '';
  const m = clean.match(/^#([0-9A-Fa-f]{6})$/);
  if (!m) return `rgba(66, 133, 244, ${alpha})`;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Returns the effective explicit HEX icon color for a folder (custom iconColor or matching folder color). */
export function getFolderIconColor(folder) {
  if (!folder) return DEFAULT_FOLDER_COLOR;
  if (typeof folder.iconColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(folder.iconColor)) {
    return folder.iconColor;
  }
  return folder.color || DEFAULT_FOLDER_COLOR;
}

/** Returns ordered ancestor chain [root, ..., target] for breadcrumb navigation. */
export function getFolderAncestors(folders, folderId) {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain = [];
  const seen = new Set();
  let cur = byId.get(folderId);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : null;
  }
  return chain;
}

/** Returns Set containing folderId plus all recursive descendant folder IDs. */
export function getDescendantFolderIds(folders, folderId) {
  const out = new Set([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Prevents circular moves: a folder cannot move into itself or any of its descendants. */
export function canMoveFolder(folders, folderId, targetParentId) {
  if (!targetParentId) return true;
  if (folderId === targetParentId) return false;
  return !getDescendantFolderIds(folders, folderId).has(targetParentId);
}

/** Counts all tests in a folder + its nested subfolders. */
export function countSubtreeTests(folders, tests, folderId) {
  const ids = getDescendantFolderIds(folders, folderId);
  return tests.filter((t) => t.folderId && ids.has(t.folderId)).length;
}

/** Recursively computes solved test count, progress percentage, and average latest score for a folder. */
export function getFolderProgressStats(folders, tests, folderId, defaultMaxScore = 100) {
  const ids = getDescendantFolderIds(folders, folderId);
  const subTests = tests.filter((t) => t.folderId && ids.has(t.folderId));
  const totalTests = subTests.length;
  let solvedTests = 0;
  let pctSum = 0;

  for (const tst of subTests) {
    const atts = Array.isArray(tst.attempts) ? tst.attempts : [];
    const full = atts.filter((a) => a.kind !== 'retry');
    const list = full.length ? full : atts;
    const latest = list.length ? list[list.length - 1] : null;
    if (latest) {
      solvedTests++;
      const max = Number(latest.maxScore) > 0 ? Number(latest.maxScore) : 100;
      pctSum += Math.max(0, Math.min(1, (Number(latest.score) || 0) / max));
    }
  }

  const progressPct = totalTests > 0 ? (solvedTests / totalTests) * 100 : 0;
  const avgPct = solvedTests > 0 ? (pctSum / solvedTests) * 100 : null;
  const avgScore = avgPct !== null ? (avgPct / 100) * (Number(defaultMaxScore) > 0 ? Number(defaultMaxScore) : 100) : null;
  return { totalTests, solvedTests, progressPct, avgPct, avgScore };
}

/** Returns full ancestor breadcrumb path and root folder styling metadata for a folderId. */
export function getFolderFullPath(folders, folderId) {
  if (!folderId) return null;
  const ancestors = getFolderAncestors(folders, folderId);
  if (!ancestors.length) return null;
  const root = ancestors[0];
  const leaf = ancestors[ancestors.length - 1];
  return {
    ancestors,
    path: ancestors.map((a) => a.name).join(' › '),
    rootColor: root.color || DEFAULT_FOLDER_COLOR,
    rootIcon: root.icon || 'folder',
    rootIconColor: getFolderIconColor(root),
    leafColor: leaf.color || DEFAULT_FOLDER_COLOR,
    leafIcon: leaf.icon || 'folder',
    leafIconColor: getFolderIconColor(leaf),
  };
}

/** Local YYYY-MM-DD key helper. */
export function toLocalDateKey(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Counts total questions answered (correct + wrong) today in local time across tests & mix attempts. */
export function computeTodaySolvedCount(tests, mixAttempts = []) {
  const today = toLocalDateKey(new Date());
  let count = 0;
  for (const tst of tests || []) {
    for (const a of tst.attempts || []) {
      if (toLocalDateKey(a.date) === today) {
        count += (Number(a.correct) || 0) + (Number(a.wrong) || 0);
      }
    }
  }
  for (const a of mixAttempts || []) {
    if (toLocalDateKey(a.date) === today) {
      count += (Number(a.correct) || 0) + (Number(a.wrong) || 0);
    }
  }
  return count;
}

/** Computes hint & explanation coverage for a saved test ("Hints ready" / "Hints · 12/20"). */
export function getTestHintCoverage(test) {
  const qs = Array.isArray(test?.questions) ? test.questions : [];
  const total = qs.length;
  let hints = 0;
  let explanations = 0;
  let covered = 0;
  for (const q of qs) {
    const hasHint = !!String(q.hint || '').trim();
    const hasExpl =
      !!String(q.explanation || '').trim() ||
      (Array.isArray(q.options) && q.options.some((o) => !!String(o.explanation || '').trim()));
    if (hasHint) hints++;
    if (hasExpl) explanations++;
    if (hasHint || hasExpl) covered++;
  }
  return {
    total,
    covered,
    hints,
    explanations,
    full: total > 0 && covered === total,
    partial: covered > 0 && covered < total,
    hasAny: covered > 0,
  };
}

/** Fisher-Yates shuffle (returns a new shuffled array). */
export function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Safely shuffles a question's options while remapping `correct`, keeping each option's
 * individual explanation AND optional `optionImages[idx]` bound 1:1 with its option.
 */
export function shuffleQuestionOptions(question) {
  if (!question?.options?.length || question.isCancelled || question.options.length < 2) return question;
  const origImages = question.optionImages || {};
  const tagged = question.options.map((o, idx) => ({
    text: o.text,
    explanation: o.explanation || '',
    image: origImages[idx] || origImages[String(idx)] || '',
    wasCorrect: o.key === question.correct,
  }));
  const shuffled = shuffleArray(tagged);
  let nextCorrect = null;
  const nextImages = {};
  const options = shuffled.map((item, idx) => {
    const key = LETTERS[idx] || String.fromCharCode(65 + idx);
    if (item.wasCorrect) nextCorrect = key;
    if (item.image) nextImages[idx] = item.image;
    return { key, text: item.text, explanation: item.explanation };
  });
  return { ...question, options, optionImages: nextImages, correct: nextCorrect };
}

/**
 * Dynamic scoring formula:
 *  - If penaltyRule > 0: Net = Correct - (Wrong / penaltyRule)
 *  - If penaltyRule === 0: Net = Correct
 *  - Score = Math.max(0, (Net / TotalQuestions) * maxScore)
 * Blanks never reduce Net or Score.
 */
export function computeScore(questions, answers, scoring = {}) {
  const maxScore = Number(scoring.maxScore) > 0 ? Number(scoring.maxScore) : 100;
  const penaltyRule = Number(scoring.penaltyRule) >= 0 ? Number(scoring.penaltyRule) : 4;

  let correct = 0;
  let wrong = 0;
  let blank = 0;
  for (const q of questions) {
    const a = answers[q.id];
    if (!a || !q.correct) blank++;
    else if (a === q.correct) correct++;
    else wrong++;
  }
  const total = questions.length;
  const net = penaltyRule > 0 ? correct - wrong / penaltyRule : correct;
  const score = total ? Math.max(0, (net / total) * maxScore) : 0;
  return {
    correct,
    wrong,
    blank,
    total,
    net,
    score: Math.round(score * 100) / 100,
    maxScore,
    penaltyRule,
  };
}

const PUA_BULLET_RE = /[\uE000-\uF8FF\uFFFD\u25AA\u25AB\u25A0\u25A1\u25CF\u25CB\u25E6\u25FE\u25FD\u2022\u2023\u2043\u2219\u25B8\u25B9]/g;

/**
 * Formats a question stem for line-by-line display of Roman itemized lists (I., II., III., IV.)
 * and bulleted lists (• ...), with strictly case-sensitive Turkish prompt transitions so
 * continuous sentences before lowercase "aşağıdakilerden hangisidir?" are NEVER split.
 */
export function formatStemForDisplay(rawStem) {
  if (!rawStem) return '';
  let s = String(rawStem)
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(PUA_BULLET_RE, '• ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/•[ \t]*/g, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Put every inline bullet item on its own line
  s = s.replace(/([^\n])\s*(•\s+)/g, '$1\n• ');

  // 1. If the stem contains "I. ..." (Roman itemized statements), split inline II./III./IV./V./VI. onto new lines
  if (/(?:^|\n|\s)I\.\s+\S/.test(s)) {
    s = s.replace(/([^\n])\s+(II|III|IV|V|VI)\.\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü0-9"“'‘])/g, '$1\n$2. ');
    s = s.replace(/([.:])\s+(I\.\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü]))/g, '$1\n$2');
  }

  // 2. Separate trailing question sentence on the last Roman (when 2+ Roman items exist) or bullet item line
  const lines = s.split('\n');
  const romanCount = lines.filter((l) => /^(?:I|II|III|IV|V|VI)\.\s+/.test(l)).length;
  let lastItemIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if ((romanCount >= 2 && /^(?:I|II|III|IV|V|VI)\.\s+/.test(lines[i])) || /^•\s+/.test(lines[i])) {
      lastItemIdx = i;
    }
  }
  if (lastItemIdx >= 0) {
    const ln = lines[lastItemIdx];
    const m = ln.match(
      /^((?:(?:I|II|III|IV|V|VI)\.\s+|•\s+).+?[.!?:”"])\s+([A-ZÇĞİÖŞÜ][^\n]*(?:yukar[ıi]da|hangisi|hangileri|do[ğg]rudur|yanl[ıi][şs]t[ıi]r|a[şs]a[ğg][ıi]dakilerden|\?)\s*)$/
    );
    if (m) {
      lines.splice(lastItemIdx, 1, m[1].trim(), '', m[2].trim());
      s = lines.join('\n');
    } else if (
      lastItemIdx + 1 < lines.length &&
      lines[lastItemIdx + 1].trim() !== '' &&
      !/^(?:(?:I|II|III|IV|V|VI)\.\s+|•\s+)/.test(lines[lastItemIdx + 1])
    ) {
      lines.splice(lastItemIdx + 1, 0, '');
      s = lines.join('\n');
    }
  }

  // 3. Strictly CASE-SENSITIVE capitalized Turkish prompt transitions (NEVER lowercase "aşağıdakilerden")
  const capTransition =
    '(?:Yukar[ıi]dakilerden|Yukar[ıi]da(?:\\s+verilen(?:lere)?)?|Yukar[ıi]daki(?:\\s+(?:c[üu]mlede|ifadeler|bilgiler|[öo]nc[üu]ller|maddeler|a[çc][ıi]klama|metinde|par[çc]ada))?|Buna\\s+g[öo]re|Bu\\s+(?:bilgilere|a[çc][ıi]klamaya|par[çc]aya|metne|verilere|geli[şs]melere)\\s+g[öo]re|A[şs]a[ğg][ıi]dakilerden)';
  s = s.replace(new RegExp(`([.?!:”"])\\s+(${capTransition})`, 'g'), '$1\n\n$2');
  s = s.replace(new RegExp(`([.?!:”"])\\n(${capTransition})`, 'g'), '$1\n\n$2');

  return s.replace(/\n{3,}/g, '\n\n').trim();
}

/** Detects structural/OCR issues on a question (excludes cancelled questions from <4 options rule). */
export function getQuestionIssues(q, expectedMinOpts = 4) {
  const issues = [];
  if (!q) return ['empty_stem'];
  const stem = String(q.text || '').trim();
  if (!stem || stem.length < 3) issues.push('empty_stem');
  const opts = Array.isArray(q.options) ? q.options : [];
  if (q.isCancelled) {
    if (opts.length < 1) issues.push('few_options');
    if (!q.correct || !opts.some((o) => o.key === q.correct)) issues.push('missing_correct');
    return issues;
  }
  if (opts.length < Math.min(4, expectedMinOpts)) issues.push('few_options');
  if (!q.hasImage && opts.some((o, i) => !String(o.text || '').trim() && !q.optionImages?.[i])) {
    issues.push('missing_option_slot');
  }
  if (/(?:^|\s)[B-E]\)\s+\S/.test(stem) && /(?:^|\s)[C-E]\)\s+\S/.test(stem)) {
    issues.push('inline_options_in_stem');
  }
  if (!q.correct || !opts.some((o) => o.key === q.correct)) issues.push('missing_correct');
  if (q.possibleOcrError) issues.push('garbled_text');
  return issues;
}

export const fmt2 = (n) => (Math.round(n * 100) / 100).toFixed(2);

export function formatDate(iso, lang) {
  try {
    return new Date(iso).toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function formatDateTime(iso, lang) {
  try {
    return new Date(iso).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function formatDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

export const blankQuestion = () => ({
  id: uid(),
  text: '',
  options: [
    { key: 'A', text: '', explanation: '' },
    { key: 'B', text: '', explanation: '' },
    { key: 'C', text: '', explanation: '' },
    { key: 'D', text: '', explanation: '' },
  ],
  correct: null,
  hint: '',
  explanation: '',
  starred: false,
  isCancelled: false,
  sourcePageIndex: null,
  questionImage: '',
  optionImages: {},
  userNote: '',
});

export const isQuestionValid = (q) => {
  if (!q || !String(q.text || '').trim()) return false;
  if (q.isCancelled) {
    return q.options?.length >= 1 && !!q.correct && q.options.some((o) => o.key === q.correct);
  }
  return (
    q.options.length >= 2 &&
    (q.hasImage || q.options.every((o, i) => o.text.trim() || !!q.optionImages?.[i])) &&
    !!q.correct &&
    q.options.some((o) => o.key === q.correct)
  );
};

/** Keep only fields we persist; ensure ids and letter keys. */
export function cleanQuestion(q) {
  const options = (q.options || []).map((o, i) => ({
    key: LETTERS[i],
    text: (o.text || '').trim(),
    explanation: (o.explanation || '').trim(),
  }));
  const cleanOptImages = {};
  if (q.optionImages && typeof q.optionImages === 'object') {
    for (let i = 0; i < options.length; i++) {
      const img = q.optionImages[i] || q.optionImages[String(i)];
      if (typeof img === 'string' && img.startsWith('data:image/')) {
        cleanOptImages[i] = img;
      }
    }
  }
  return {
    id: q.id || uid(),
    text: (q.text || '').trim(),
    options,
    correct: q.correct && options.some((o) => o.key === q.correct) ? q.correct : null,
    hint: (q.hint || '').trim(),
    explanation: (q.explanation || '').trim(),
    flagged: !!q.flagged,
    starred: !!q.starred,
    isCancelled: !!q.isCancelled,
    hasImage: !!q.hasImage,
    possibleOcrError: !!q.possibleOcrError,
    sourcePageIndex: Number.isInteger(q.sourcePageIndex) ? q.sourcePageIndex : null,
    questionImage: typeof q.questionImage === 'string' && q.questionImage.startsWith('data:image/') ? q.questionImage : '',
    optionImages: cleanOptImages,
    userNote: (q.userNote || '').trim(),
  };
}

export function sampleQuestions(lang) {
  const tr = lang === 'tr';
  const mk = (text, opts, correct, hint, explanation) => ({
    id: uid(),
    text,
    options: opts.map((o, i) => ({ key: LETTERS[i], text: o[0], explanation: o[1] })),
    correct,
    hint,
    explanation,
    starred: false,
    isCancelled: false,
    sourcePageIndex: null,
    questionImage: '',
    optionImages: {},
    userNote: '',
  });
  return tr
    ? [
        mk(
          'Türkiye\'nin başkenti neresidir?',
          [
            ['İstanbul', 'İstanbul en kalabalık şehirdir ancak başkent değildir.'],
            ['Ankara', 'Ankara 1923\'ten beri Türkiye Cumhuriyeti\'nin başkentidir.'],
            ['İzmir', 'İzmir önemli bir liman kentidir, başkent değildir.'],
            ['Bursa', 'Bursa eski bir Osmanlı başkentidir, bugünkü başkent değildir.'],
          ],
          'B',
          'Cumhuriyetin ilanıyla birlikte başkent İç Anadolu\'ya taşındı.',
          'Ankara, 13 Ekim 1923\'te başkent ilan edildi.'
        ),
        mk(
          'Suyun kimyasal formülü nedir?',
          [
            ['CO2', 'CO2 karbondioksittir.'],
            ['O2', 'O2 moleküler oksijendir.'],
            ['H2O', 'İki hidrojen ve bir oksijen atomundan oluşur.'],
            ['NaCl', 'NaCl sofra tuzudur.'],
          ],
          'C',
          'İçinde iki hidrojen atomu bulunur.',
          'Su molekülü iki hidrojen ve bir oksijen atomundan oluşur.'
        ),
        mk(
          '7 × 8 işleminin sonucu kaçtır?',
          [
            ['54', '54, 6 × 9 sonucudur.'],
            ['56', '7 × 8 = 56.'],
            ['58', '58 çarpım tablosunda 7 ile 8\'in sonucu değildir.'],
            ['64', '64, 8 × 8 sonucudur.'],
          ],
          'B',
          '7 × 8 = 7 × 10 − 7 × 2 olarak düşünebilirsin.',
          '7 × 8 = 56.'
        ),
      ]
    : [
        mk(
          'What is the capital of France?',
          [
            ['Lyon', 'Lyon is a large city but not the capital.'],
            ['Marseille', 'Marseille is a major port, not the capital.'],
            ['Paris', 'Paris has been the capital of France for centuries.'],
            ['Nice', 'Nice is a coastal resort city.'],
          ],
          'C',
          'The Eiffel Tower is located in this city.',
          'Paris is the capital and largest city of France.'
        ),
        mk(
          'What is the chemical formula of water?',
          [
            ['CO2', 'CO2 is carbon dioxide.'],
            ['O2', 'O2 is molecular oxygen.'],
            ['NaCl', 'NaCl is table salt.'],
            ['H2O', 'Two hydrogen atoms bonded to one oxygen atom.'],
          ],
          'D',
          'It contains two hydrogen atoms.',
          'A water molecule has two hydrogen atoms and one oxygen atom.'
        ),
        mk(
          'What is 7 × 8?',
          [
            ['54', '54 is 6 × 9.'],
            ['56', '7 × 8 = 56.'],
            ['58', '58 is not a product of 7 and 8.'],
            ['64', '64 is 8 × 8.'],
          ],
          'B',
          'Think of 7 × 10 minus 7 × 2.',
          '7 × 8 = 56.'
        ),
      ];
}

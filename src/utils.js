export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export const DEFAULT_FOLDER_COLOR = '#4285F4';

export const FOLDER_COLORS = [
  { hex: '#4285F4', nameEn: 'Blue', nameTr: 'Mavi' },
  { hex: '#34A853', nameEn: 'Emerald', nameTr: 'Zümrüt' },
  { hex: '#F59E0B', nameEn: 'Amber', nameTr: 'Kehribar' },
  { hex: '#EA4335', nameEn: 'Rose', nameTr: 'Kırmızı' },
  { hex: '#A855F7', nameEn: 'Purple', nameTr: 'Mor' },
  { hex: '#06B6D4', nameEn: 'Cyan', nameTr: 'Camgöbeği' },
  { hex: '#EC4899', nameEn: 'Pink', nameTr: 'Pembe' },
  { hex: '#64748B', nameEn: 'Slate', nameTr: 'Arduvaz' },
];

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

/**
 * Formats a question stem for line-by-line display of Roman itemized lists (I., II., III., IV.)
 * and clean paragraph separation before the final question sentence.
 */
export function formatStemForDisplay(rawStem) {
  if (!rawStem) return '';
  let s = String(rawStem)
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (/(?:^|\n|\s)I\.\s+\S/.test(s)) {
    s = s.replace(/([^\n])\s+(II|III|IV|V|VI)\.\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü0-9"“'‘])/g, '$1\n$2. ');
    s = s.replace(/([.:])\s+(I\.\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü]))/g, '$1\n$2');
  }

  const lines = s.split('\n');
  let lastRomanIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^(?:I|II|III|IV|V|VI)\.\s+/.test(lines[i])) lastRomanIdx = i;
  }
  if (lastRomanIdx >= 0) {
    const ln = lines[lastRomanIdx];
    const m = ln.match(
      /^((?:I|II|III|IV|V|VI)\.\s+.+?[.!?:])\s+([A-ZÇĞİÖŞÜ][^\n]*(?:yukar[ıi]da|hangisi|hangileri|do[ğg]rudur|yanl[ıi][şs]t[ıi]r|a[şs]a[ğg][ıi]dakilerden|\?)\s*)$/i
    );
    if (m) {
      lines.splice(lastRomanIdx, 1, m[1].trim(), '', m[2].trim());
      s = lines.join('\n');
    } else if (
      lastRomanIdx + 1 < lines.length &&
      lines[lastRomanIdx + 1].trim() !== '' &&
      !/^(?:I|II|III|IV|V|VI)\.\s+/.test(lines[lastRomanIdx + 1])
    ) {
      lines.splice(lastRomanIdx + 1, 0, '');
      s = lines.join('\n');
    }
  }

  const capTransition =
    '(?:Yukar[ıi]dakilerden|Yukar[ıi]da\\s+verilen(?:lere)?|Yukar[ıi]daki\\s+(?:c[üu]mlede|ifadeler|bilgiler|[öo]nc[üu]ller|maddeler|a[çc][ıi]klama|metinde|par[çc]ada)|Buna\\s+g[öo]re,|Bu\\s+(?:bilgilere|a[çc][ıi]klamaya|par[çc]aya|metne|verilere)\\s+g[öo]re)';
  s = s.replace(new RegExp(`([.?!:])\\s+(${capTransition})`, 'g'), '$1\n\n$2');
  s = s.replace(new RegExp(`([^\\n])\\n(${capTransition})`, 'g'), '$1\n\n$2');

  return s.replace(/\n{3,}/g, '\n\n').trim();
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
});

export const isQuestionValid = (q) =>
  !!q.text.trim() &&
  q.options.length >= 2 &&
  (q.hasImage || q.options.every((o) => o.text.trim())) &&
  !!q.correct &&
  q.options.some((o) => o.key === q.correct);

/** Keep only fields we persist; ensure ids and letter keys. */
export function cleanQuestion(q) {
  const options = (q.options || []).map((o, i) => ({
    key: LETTERS[i],
    text: (o.text || '').trim(),
    explanation: (o.explanation || '').trim(),
  }));
  return {
    id: q.id || uid(),
    text: (q.text || '').trim(),
    options,
    correct: q.correct && options.some((o) => o.key === q.correct) ? q.correct : null,
    hint: (q.hint || '').trim(),
    explanation: (q.explanation || '').trim(),
    flagged: !!q.flagged,
    hasImage: !!q.hasImage,
    possibleOcrError: !!q.possibleOcrError,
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

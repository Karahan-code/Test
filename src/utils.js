export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

/** Net = correct - wrong/4 ; Score = max(0, net/total*100). Blanks never reduce the score. */
export function computeScore(questions, answers) {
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
  const net = correct - wrong / 4;
  const score = total ? Math.max(0, (net / total) * 100) : 0;
  return { correct, wrong, blank, total, net, score: Math.round(score * 100) / 100 };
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

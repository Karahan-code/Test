'use strict';
// Comprehensive offline parser tests: `npm run test:parser`
// Covers: classic text, two-column AÖF layouts, rotated watermarks, top/bottom margins,
// decomposed Unicode NFC, separate-box 1. / A) alignment, horizontal answer key tables
// (with missing/noisy tokens), image-based option detection, and multi-booklet A/B splitting.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const parser = require('../electron/parser.cjs');
const {
  parseText,
  parsePdfDocument,
  parseStructuredPages,
  parseHorizontalAnswerTable,
  splitTwoColumns,
  buildLines,
  formatQuestionStem,
  isGarbledText,
  inspectQuestionIssues,
  renderPdfPagePng,
  rescanSpecificQuestions,
} = parser;

// ---------------------------------------------------------------------------
// 1. Classic plain-text tests
// ---------------------------------------------------------------------------
const classic = `
GENERAL KNOWLEDGE TEST
Page 1
1. What is the capital of Turkey?
A) Istanbul
B) Ankara
C) Izmir
D) Bursa
E) Antalya
2. Which gas do plants absorb? A) Oxygen B) Nitrogen C) Carbon dioxide D) Helium
3) 7 x 8 = ?
A. 54
B. 56
C. 58
D. 64
4. Su 100 °C'de ne olur?
a) Donar
b) Kaynar
c) Kırılır
d) Kokar
Sayfa 2
5. Which of the following is a prime number?
A) 4
B) 6
C) 9
D) 11

ANSWER KEY
1-B 2-C 3-B
4. B 5. D
`;
const rClassic = parseText(classic);
assert.strictEqual(rClassic.questions.length, 5, 'classic question count');
assert.deepStrictEqual(rClassic.questions.map((q) => q.correct), ['B', 'C', 'B', 'B', 'D']);
assert.strictEqual(rClassic.questions[0].options.length, 5);
assert.strictEqual(rClassic.questions[1].options.length, 4, 'inline options');
assert.strictEqual(rClassic.questions[1].options[2].text, 'Carbon dioxide');
assert.strictEqual(rClassic.questions[3].options[1].text, 'Kaynar', 'lowercase options');
assert.ok(rClassic.hasKey);
assert.strictEqual(rClassic.warnings.length, 0);

// Hyphenated questions + short Cevap Anahtarı + inline Cevap:
const r2 = parseText(`1. Foo?\nA) A\nB) B\n2. Bar?\nA) a\nB) b\nCevap: B\n3. Baz?\nA) a\nB) b\n1-A\n2-B\n3-A`);
assert.deepStrictEqual(r2.questions.map((q) => q.correct), ['A', 'B', 'A']);
assert.strictEqual(r2.questions[0].options[0].text, 'A', 'option text matching its own letter');

const r3 = parseText(`1- Hangisi gezegendir?\nA) Ay\nB) Mars\n2- 2+2 kaçtır?\nA) 4\nB) 5\nCevap Anahtarı: 1-B 2-A`);
assert.strictEqual(r3.questions.length, 2);
assert.deepStrictEqual(r3.questions.map((q) => q.correct), ['B', 'A']);

// ---------------------------------------------------------------------------
// 2. Coordinate-based AÖF two-column + watermark + horizontal table + A/B booklets
// ---------------------------------------------------------------------------
const W = 595;
const H = 842;

function item(str, x, y, opts = {}) {
  const fontSize = opts.fontSize ?? 10;
  const width = opts.width ?? Math.max(6, str.length * fontSize * 0.52);
  const rotated = !!opts.rotated;
  return {
    str: str.normalize('NFC'),
    x,
    y,
    width,
    height: fontSize,
    fontSize,
    a: rotated ? fontSize * 0.7 : fontSize,
    b: rotated ? fontSize * 0.7 : 0,
    c: rotated ? -fontSize * 0.7 : 0,
    d: rotated ? fontSize * 0.7 : fontSize,
    rotated,
  };
}

function makeChrome(booklet, pageNum) {
  return [
    // Top margin AOSDESTEK header (y > H - 55)
    item('Açıköğretim Sistemi ile ilgili merak ettiğiniz her şey AOSDESTEK Sisteminde. aosdestek.anadolu.edu.tr', 30, H - 25, { fontSize: 8, width: 530 }),
    // Repeating exam session header
    item(`2022 GÜZ DÖNEM SONU - ${booklet}`, 55, H - 85, { fontSize: 9 }),
    // Giant booklet letter stamp (fontSize 24 > 16)
    item(booklet, W - 70, H - 85, { fontSize: 24, width: 18 }),
    // Diagonal rotated watermark right across the center gutter!
    item('Anadolu Üniversitesi Açıköğretim Sistemi', 80, 420, { fontSize: 30, width: 420, rotated: true }),
    item('2021 - 2022 Güz Dönemi', 130, 360, { fontSize: 30, width: 320, rotated: true }),
    item('Dönem Sonu Sınavı', 160, 300, { fontSize: 30, width: 280, rotated: true }),
    // Bottom copyright footer (y < 60)
    item('Anadolu Üniversitesi tarafından hazırlanmış olan bu testlerin her hakkı saklıdır. Kopya edilmesi yasaktır.', 30, 38, { fontSize: 7.5, width: 530 }),
    item(String(pageNum), W / 2, 22, { fontSize: 9, width: 10 }),
  ];
}

function makeQuestionItems(num, stemLines, options, colX, startY) {
  const out = [];
  let y = startY;
  // Separate box for question number slightly to the left on same baseline (±1.5pt jitter)
  out.push(item(`${num}.`, colX - 18, y + 1.2, { width: 14 }));
  for (const ln of stemLines) {
    out.push(item(ln, colX, y, { width: Math.min(210, ln.length * 5) }));
    y -= 13;
  }
  y -= 4;
  for (const [letter, txt] of options) {
    out.push(item(`${letter})`, colX + 4, y - 0.8, { width: 12 }));
    if (txt) {
      for (let li = 0; li < txt.length; li++) {
        out.push(item(txt[li], colX + 20, y, { width: Math.min(190, txt[li].length * 5) }));
        if (li + 1 < txt.length) y -= 12;
      }
    }
    y -= 14;
  }
  return out;
}

function makeAnswerKeyPage(booklet, answers, pageNum, opts = {}) {
  const items = [
    ...makeChrome(booklet, pageNum),
    item('İÇERİK YÖNETİM SİSTEMLERİ', 210, H - 150, { fontSize: 12 }),
    item(`${booklet} Grubu Cevap Anahtarı`, 225, H - 172, { fontSize: 11 }),
  ];
  const startX = 70;
  const pitch = 22;
  const numY = H - 205;
  const ansY = H - 222;
  answers.forEach((ans, idx) => {
    const x = startX + idx * pitch;
    items.push(item(String(idx + 1), x, numY, { width: 12, fontSize: 9.5 }));
    if (ans) {
      // slight x jitter to verify nearest-column matching
      items.push(item(ans, x + ((idx % 3) - 1) * 1.5, ansY, { width: 10, fontSize: 9.5 }));
    }
  });
  // Optional stray noise token on answer row (must NOT shift remaining answers!)
  if (opts.noisyToken) {
    items.push(item('*', startX + opts.noisyAt * pitch, ansY, { width: 6, fontSize: 9.5 }));
  }
  return { pageNum, pageWidth: W, pageHeight: H, rawItems: items, hasImages: false };
}

// Build an 8-page AÖF-style mock exam (Booklet A: 6 Qs + Horizontal Key, Booklet B: 6 Qs + Horizontal Key)
// Includes: centered title on Page 1, decomposed Unicode (o\u0308, g\u0306), empty icon options (Q5), image stem (Q6).
const aofPages = [
  // Booklet A, Page 1 (Q1-Q2 left col, Q3-Q4 right col)
  {
    pageNum: 1,
    pageWidth: W,
    pageHeight: H,
    hasImages: false,
    rawItems: [
      ...makeChrome('A', 1),
      item('İÇERİK YÖNETİM SİSTEMLERİ', 210, H - 72, { fontSize: 13, width: 185 }),
      ...makeQuestionItems(
        1,
        ['Bilgisayar dilinde yazılmış ve kullanıcılar', 'tarafından okunabilen komutlar kümesine ne', 'ad verilir?'],
        [
          ['A', ['Kaynak kod']],
          ['B', ['Sunucu']],
          ['C', ['İYS']],
          ['D', ['İstemci']],
          ['E', ['CMS']],
        ],
        72,
        H - 130
      ),
      ...makeQuestionItems(
        2,
        ['I. Tomcat', 'II. PHP', 'III. MySQL', 'Yukarıdakilerden hangileri Joomla kurulumu içindir?'],
        [
          ['A', ['Yalnız I']],
          ['B', ['Yalnız II']],
          ['C', ['I ve II']],
          ['D', ['II ve III']],
          ['E', ['I, II ve III']],
        ],
        72,
        H - 360
      ),
      ...makeQuestionItems(
        3,
        // Decomposed Unicode: isteg\u0306e o\u0308zel ... sag\u0306layan
        ['Drupal\'de veritabanı sorgulamaları yaparak', 'isteg\u0306e o\u0308zel listeleme yapıp ekrana yansıtmayı', 'sag\u0306layan eklenti hangisidir?'],
        [
          ['A', ['Yol']],
          ['B', ['Panel']],
          ['C', ['Gösterim']],
          ['D', ['Yorum']],
          ['E', ['Blok']],
        ],
        332,
        H - 130
      ),
      ...makeQuestionItems(
        4,
        ['Aşağıdakilerden hangisi Drupal 8 kurulumu', 'için Web sunucu gereksinimlerinden biridir?'],
        [
          ['A', ['Nginx 1.8.x ve üzeri sürüm']],
          ['B', ['PHP 5.5.9 ve üzeri sürüm']],
          ['C', ['Disk alanında en az 15MB, tercihen 60MB', 'boş alan']],
          ['D', ['Microsoft SQL Server']],
          ['E', ['SSL sunucusu']],
        ],
        332,
        H - 360
      ),
    ],
  },
  // Booklet A, Page 2 (Q5 left col = icon options, Q6 right col = image in stem)
  {
    pageNum: 2,
    pageWidth: W,
    pageHeight: H,
    hasImages: true,
    rawItems: [
      ...makeChrome('A', 2),
      ...makeQuestionItems(
        5,
        ['Aşağıdakilerden hangisi DNN platformunda', 'sayfa yönetiminde kullanılan ikonlar arasında', 'yer almaz?'],
        [
          ['A', null],
          ['B', null],
          ['C', null],
          ['D', null],
          ['E', null],
        ],
        72,
        H - 130
      ),
      ...makeQuestionItems(
        6,
        ['DNN platformunda içerik oluşturmada', 'kullanılan yukarıdaki ikonun modül işlevi', 'aşağıdakilerden hangisidir?'],
        [
          ['A', ['Site haritası yapılandırma ekranını göstermek']],
          ['B', ['Kullanıcı profillerini göstermek']],
          ['C', ['Etiket yönetimi eklemek']],
          ['D', ['Dosya yöneticisi koymak']],
          ['E', ['Mesaj ve bildirimleri yönetmek']],
        ],
        332,
        H - 180
      ),
    ],
  },
  // Booklet A, Page 3: Horizontal Answer Key Table
  makeAnswerKeyPage('A', ['A', 'D', 'C', 'E', 'B', 'A'], 3),

  // Booklet B, Page 4 (Q1-Q2 left, Q3-Q4 right)
  {
    pageNum: 4,
    pageWidth: W,
    pageHeight: H,
    hasImages: false,
    rawItems: [
      ...makeChrome('B', 1),
      item('İÇERİK YÖNETİM SİSTEMLERİ', 210, H - 72, { fontSize: 13, width: 185 }),
      ...makeQuestionItems(
        1,
        ['Drupal\'de veritabanı sorgulamaları yaparak', 'listeleme yapan eklenti hangisidir?'],
        [
          ['A', ['Yorum']],
          ['B', ['Panel']],
          ['C', ['Blok']],
          ['D', ['Yol']],
          ['E', ['Gösterim']],
        ],
        72,
        H - 130
      ),
      ...makeQuestionItems(
        2,
        ['Bilgisayar dilinde yazılmış komutlar kümesi nedir?'],
        [
          ['A', ['CMS']],
          ['B', ['Kaynak kod']],
          ['C', ['İYS']],
          ['D', ['İstemci']],
          ['E', ['Sunucu']],
        ],
        72,
        H - 360
      ),
      ...makeQuestionItems(
        3,
        ['CraftCMS eklentileri hangi klasördedir?'],
        [
          ['A', ['Storage']],
          ['B', ['Runtime']],
          ['C', ['Plugins']],
          ['D', ['Templates']],
          ['E', ['Backups']],
        ],
        332,
        H - 130
      ),
      ...makeQuestionItems(
        4,
        ['Microsoft ASP.NET tabanlı İYS hangisidir?'],
        [
          ['A', ['Joomla']],
          ['B', ['Apache']],
          ['C', ['Moodle']],
          ['D', ['DotNetNuke']],
          ['E', ['Drupal']],
        ],
        332,
        H - 360
      ),
    ],
  },
  // Booklet B, Page 5: Horizontal Answer Key Table with missing Q2 answer + noise token (must NOT shift Q3/Q4!)
  makeAnswerKeyPage('B', ['E', null, 'C', 'D'], 2, { noisyToken: true, noisyAt: 1 }),
];

const resAof = parseStructuredPages(aofPages, 'İÇERİK YÖNETİM SİSTEMLERİ');
assert.strictEqual(resAof.booklets.length, 2, 'should split into Booklet A and Booklet B');
assert.strictEqual(resAof.booklets[0].label, 'A Grubu');
assert.strictEqual(resAof.booklets[1].label, 'B Grubu');

// Verify Booklet A
const bA = resAof.booklets[0];
assert.strictEqual(bA.questions.length, 6, 'Booklet A should have all 6 questions');
assert.strictEqual(bA.questions[0].text, 'Bilgisayar dilinde yazılmış ve kullanıcılar tarafından okunabilen komutlar kümesine ne ad verilir?');
assert.strictEqual(bA.questions[0].options[0].text, 'Kaynak kod');
assert.strictEqual(bA.questions[2].text.includes('isteğe özel'), true, 'NFC normalized Turkish characters');
assert.strictEqual(bA.questions[2].text.includes('sağlayan'), true, 'NFC normalized ğ');
assert.strictEqual(bA.questions[3].options[2].text, 'Disk alanında en az 15MB, tercihen 60MB boş alan', 'multi-line option preserved');
assert.deepStrictEqual(bA.questions.map((q) => q.correct), ['A', 'D', 'C', 'E', 'B', 'A'], 'Booklet A horizontal answer key exact');
assert.strictEqual(bA.questions[4].options.length, 5, 'Q5 icon-only options preserved');
assert.strictEqual(bA.questions[4].hasImage, true, 'Q5 flagged as image-based');
assert.strictEqual(bA.questions[5].hasImage, true, 'Q6 stem image cue flagged as image-based');
assert.strictEqual(bA.questions[0].hasImage, false, 'text-only question not flagged');
assert.ok(bA.warnings.some((w) => w.code === 'has_images' && w.n === 2), 'has_images warning reported');

// Verify Booklet B (including x-aligned non-shifting when Q2 is missing/noisy!)
const bB = resAof.booklets[1];
assert.strictEqual(bB.questions.length, 4, 'Booklet B should have 4 questions');
assert.strictEqual(bB.questions[0].correct, 'E');
assert.strictEqual(bB.questions[1].correct, null, 'missing/noisy Q2 stays null');
assert.strictEqual(bB.questions[2].correct, 'C', 'Q3 NOT shifted by missing Q2');
assert.strictEqual(bB.questions[3].correct, 'D', 'Q4 NOT shifted by missing Q2');

// Verify watermark & boilerplate never leaked into any question text or option
for (const bk of resAof.booklets) {
  for (const q of bk.questions) {
    const allTxt = q.text + ' ' + q.options.map((o) => o.text).join(' ');
    assert.ok(!/AOSDESTEK|Anadolu|saklıdır|Dönem Sonu|2022 GÜZ/i.test(allTxt), `leaked chrome in Q${q.number}: ${allTxt}`);
  }
}

// ---------------------------------------------------------------------------
// 3. Itemized stem formatting + Garbled CID-shift option detector
// ---------------------------------------------------------------------------
assert.strictEqual(isGarbledText('TJRUQFYJX'), true, 'CID-shifted Templates');
assert.strictEqual(isGarbledText('KF^SFP PTI'), true, 'CID-shifted Kaynak kod');
assert.strictEqual(isGarbledText('X^XYJR'), true, 'CID-shifted with caret');
assert.strictEqual(isGarbledText('KFXPQ'), true, 'length 5 zero-vowel all-caps');
assert.strictEqual(isGarbledText('Templates'), false, 'normal word');
assert.strictEqual(isGarbledText('Kaynak kod'), false, 'normal Turkish');
assert.strictEqual(isGarbledText('HTTPS'), false, 'whitelisted acronym HTTPS');
assert.strictEqual(isGarbledText('I, II ve III'), false, 'Roman numerals');

const flatItemized =
  "I. Drupal'da kullanıcı tanımlı içerik türleri oluşturmayı sağlar. II. Mevcut içerik türlerini genişletmek mümkündür. III. Yeni türler oluşturmak mümkündür. IV. Varsayılan kurulumla gelir. Drupal İçerik Yapılandırma Aracı ile ilgili yukarıda verilenlerden hangileri doğrudur?";
const formattedStem = formatQuestionStem(flatItemized);
assert.strictEqual(
  formattedStem,
  "I. Drupal'da kullanıcı tanımlı içerik türleri oluşturmayı sağlar.\nII. Mevcut içerik türlerini genişletmek mümkündür.\nIII. Yeni türler oluşturmak mümkündür.\nIV. Varsayılan kurulumla gelir.\n\nDrupal İçerik Yapılandırma Aracı ile ilgili yukarıda verilenlerden hangileri doğrudur?",
  'itemized Roman stem formatted line-by-line with prompt gap'
);

const flatSetup =
  'Öğrenme nesnelerinin bir araya getirilerek daha büyük içeriklere dönüştürülmesine ------- adı verilir. Yukarıdaki cümlede boş bırakılan yeri aşağıdakilerden hangisi doğru şekilde tamamlar?';
assert.ok(formatQuestionStem(flatSetup).includes('\n\nYukarıdaki cümlede'), 'setup + prompt gap');

// ---------------------------------------------------------------------------
// 3b. v1.5.0 Accuracy & Formatting Tests
// ---------------------------------------------------------------------------
// 1. Mid-sentence lowercase "aşağıdakilerden hangisidir?" must NEVER be split!
const singleSentence =
  'Osmanlı İmparatorluğu döneminde III. Selim tarafından kurulan Nizam-ı Cedid ordusunun finansmanı için oluşturulan hazine aşağıdakilerden hangisidir?';
const formattedSingle = formatQuestionStem(singleSentence);
assert.strictEqual(
  formattedSingle.includes('\n'),
  false,
  `must NOT split mid-sentence before lowercase aşağıdakilerden: ${JSON.stringify(formattedSingle)}`
);

// Capitalized transition after terminal punctuation SHOULD split into a new paragraph
const twoSentence =
  'III. Selim döneminde birçok ıslahat yapılmıştır. Aşağıdakilerden hangisi bu döneme ait değildir?';
assert.strictEqual(
  formatQuestionStem(twoSentence),
  'III. Selim döneminde birçok ıslahat yapılmıştır.\n\nAşağıdakilerden hangisi bu döneme ait değildir?',
  'capitalized transition after period creates paragraph gap'
);

// 2. Private-Use bullet glyphs (\uF0B7, \uF0A7, \uE001, ▪, \uFFFD) normalized to "• " on separate lines
const puaStem =
  'Bir sistemin temel özellikleri:\n\uF0B7 Hızlı çalışır \uF0A7 Güvenlidir ▪ Ölçeklenebilir.\nYukarıdakilerden hangileri doğrudur?';
const formattedPua = formatQuestionStem(puaStem);
assert.ok(formattedPua.includes('\n• Hızlı çalışır\n• Güvenlidir\n• Ölçeklenebilir.\n\nYukarıdakilerden'), `PUA bullets formatted cleanly: ${formattedPua}`);

// 3. Missing Option A) recovery: B)-E) MUST still extract into option cards instead of trapped inside stem!
const missingAText = `1. Hangi protokol güvenlidir?
B) HTTP
C) HTTPS
D) FTP
E) Telnet`;
const rMissingA = parseText(missingAText);
assert.strictEqual(rMissingA.questions.length, 1);
assert.strictEqual(rMissingA.questions[0].options.length, 5, 'missing A inserts placeholder A + preserves B..E');
assert.strictEqual(rMissingA.questions[0].options[0].key, 'A');
assert.strictEqual(rMissingA.questions[0].options[0].text, '');
assert.strictEqual(rMissingA.questions[0].options[1].text, 'HTTP');
assert.strictEqual(rMissingA.questions[0].options[2].text, 'HTTPS');
assert.strictEqual(rMissingA.questions[0].options[4].text, 'Telnet');
assert.strictEqual(rMissingA.questions[0].text.includes('B)'), false, 'B) must not be trapped in stem');

// 4. Dynamic footer cutoff: option E at y=50 right above copyright footer at y=36 MUST NOT be clipped!
const bottomOptPage = {
  pageNum: 1,
  pageWidth: W,
  pageHeight: H,
  hasImages: false,
  rawItems: [
    item('Anadolu Üniversitesi tarafından hazırlanmış olan bu testlerin her hakkı saklıdır.', 30, 34, { fontSize: 7.5, width: 520 }),
    item('1', W / 2, 18, { fontSize: 9, width: 10 }),
    item('1.', 54, 150, { width: 14 }),
    item('Aşağıdakilerden hangisi bir tarayıcıdır?', 72, 150, { width: 200 }),
    item('A)', 76, 128, { width: 12 }),
    item('Linux', 92, 128, { width: 40 }),
    item('B)', 76, 110, { width: 12 }),
    item('Apache', 92, 110, { width: 45 }),
    item('C)', 76, 92, { width: 12 }),
    item('MySQL', 92, 92, { width: 45 }),
    item('D)', 76, 72, { width: 12 }),
    item('Node.js', 92, 72, { width: 45 }),
    item('E)', 76, 52, { width: 12 }),
    item('Firefox', 92, 52, { width: 45 }),
  ],
};
const rBottom = parseStructuredPages([bottomOptPage], 'FooterTest');
assert.strictEqual(rBottom.questions.length, 1);
assert.strictEqual(rBottom.questions[0].options.length, 5, 'option E at y=52 above y=34 copyright must NOT be clipped');
assert.strictEqual(rBottom.questions[0].options[4].text, 'Firefox');

// ---------------------------------------------------------------------------
// 3c. v1.6.0 Cancelled Questions & sourcePageIndex Tests
// ---------------------------------------------------------------------------
const cancelledTr = parseText(`1. 1923 yılında cumhuriyet ilan edilmiştir.
A) Doğru
B) Yanlış
C) Belirsiz
D) Hiçbiri
2. Bu soru iptal edilmiştir.
3. This question has been cancelled by the exam board.
4. Ankara hangi bölgededir?
A) Ege
B) İç Anadolu
C) Akdeniz
D) Marmara
Cevap Anahtarı: 1-A 4-B`);

assert.strictEqual(cancelledTr.questions.length, 4, 'cancelled questions kept in sequence');
assert.strictEqual(cancelledTr.questions[1].isCancelled, true, 'TR cancelled detected');
assert.strictEqual(cancelledTr.questions[1].options.length, 1, 'TR cancelled has exactly 1 option');
assert.strictEqual(cancelledTr.questions[1].correct, 'A', 'TR cancelled correct is A (index 0)');
assert.ok(cancelledTr.questions[1].options[0].text.includes('Bu soru iptal edilmiştir'), 'TR cancelled option label');
assert.deepStrictEqual(
  inspectQuestionIssues(cancelledTr.questions[1], { hasKey: true }),
  [],
  'cancelled TR question must be excluded from <4 options error checks'
);

assert.strictEqual(cancelledTr.questions[2].isCancelled, true, 'EN cancelled detected');
assert.strictEqual(cancelledTr.questions[2].options.length, 1, 'EN cancelled has exactly 1 option');
assert.strictEqual(cancelledTr.questions[2].correct, 'A', 'EN cancelled correct is A (index 0)');
assert.ok(cancelledTr.questions[2].options[0].text.includes('This question was cancelled'), 'EN cancelled option label');
assert.deepStrictEqual(
  inspectQuestionIssues(cancelledTr.questions[2], { hasKey: true }),
  [],
  'cancelled EN question must be excluded from <4 options error checks'
);

// Verify sourcePageIndex on AÖF multi-page parse (0-based)
assert.strictEqual(resAof.booklets[0].questions[0].sourcePageIndex, 0, 'Q1 on page 1 -> sourcePageIndex 0');
assert.strictEqual(resAof.booklets[0].questions[4].sourcePageIndex, 1, 'Q5 on page 2 -> sourcePageIndex 1');
assert.strictEqual(resAof.booklets[1].questions[0].sourcePageIndex, 3, 'Booklet B Q1 on page 4 -> sourcePageIndex 3');

// ---------------------------------------------------------------------------
// 4. Real PDF binary tests via MuPDF WASM (including v1.6.0 renderPdfPagePng & rescan)
// ---------------------------------------------------------------------------
(async () => {
  const samplePdfPath = path.join(__dirname, '..', 'samples', 'sample-test.pdf');
  if (fs.existsSync(samplePdfPath)) {
    const buf = fs.readFileSync(samplePdfPath);
    const pdfRes = await parsePdfDocument(buf, 'sample-test.pdf');
    assert.strictEqual(pdfRes.empty, false);
    assert.strictEqual(pdfRes.booklets.length, 1);
    assert.strictEqual(pdfRes.questions.length, 6);
    assert.deepStrictEqual(pdfRes.questions.map((q) => q.correct), ['B', 'C', 'B', 'D', 'B', 'C']);
    assert.strictEqual(pdfRes.questions[0].text, "Türkiye'nin başkenti neresidir?");
    assert.strictEqual(typeof pdfRes.questions[0].sourcePageIndex, 'number');

    // v1.6.0 MuPDF Page-to-PNG preview render
    const rendered = await renderPdfPagePng(buf, 0, 1.5);
    assert.strictEqual(rendered.ok, true, 'renderPdfPagePng returns ok');
    assert.ok(rendered.dataUrl.startsWith('data:image/png;base64,'), 'valid PNG dataUrl');
    assert.ok(rendered.pageCount >= 1 && rendered.width > 100 && rendered.height > 100, 'valid dimensions');

    // v1.6.0 Targeted rescan of specific questions
    const rescan = await rescanSpecificQuestions(buf, {
      questionNumbers: [1, 4],
      bookletIndex: 0,
      fileName: 'sample-test.pdf',
    });
    assert.strictEqual(rescan.ok, true, 'rescanSpecificQuestions succeeds');
    assert.ok(rescan.repaired[1] && rescan.repaired[4], 'repaired map contains requested numbers only');
    assert.strictEqual(rescan.repaired[2], undefined, 'untouched question excluded');
    assert.strictEqual(rescan.repaired[1].correct, 'B');
    assert.strictEqual(rescan.repaired[4].correct, 'D');
  }

  // ---- v1.8.0: Turkish glyph normalization & encoding repair ----
  assert.strictEqual(
    parser.repairTurkishGlyphs('g\u0306 G\u0306 s\u0327 s\u0326 c\u0327 o\u0308 u\u0308 I\u0307'),
    'ğ Ğ ş ş ç ö ü İ',
    'Combining diacritics fold cleanly to NFC Turkish'
  );
  assert.strictEqual(
    parser.repairTurkishGlyphs('Ä± Ä° ÅŸ Åž ÄŸ Äž Ã§ Ã‡ Ã¶ Ã– Ã¼ Ãœ'),
    'ı İ ş Ş ğ Ğ ç Ç ö Ö ü Ü',
    'Double-encoded UTF-8 mojibake repairs cleanly'
  );
  assert.strictEqual(
    parser.repairTurkishGlyphs('Aþaðýdakilerden hangisi deðildir? Ýstanbul'),
    'Aşağıdakilerden hangisi değildir? İstanbul',
    'Context-aware Win1252<->Win1254 Turkish swap repairs cleanly'
  );
  assert.strictEqual(
    parser.repairTurkishGlyphs('Björk & Þór'),
    'Björk & Þór',
    'Non-Turkish Nordic/German names stay untouched without Turkish cues'
  );
  assert.strictEqual(
    parser.repairTurkishGlyphs('Þýk A', { forceTurkish: true }),
    'Şık A',
    'forceTurkish repairs short strings from Turkish PDF fonts'
  );
  assert.strictEqual(
    parser.hasSuspiciousTurkishEncoding('Aşağıdakilerden biri değildir'),
    false,
    'Clean Turkish text is not flagged'
  );
  assert.strictEqual(
    parser.hasSuspiciousTurkishEncoding('Aþaðýdakilerden'),
    true,
    'Unresolved Win1252 Turkish artifact is flagged'
  );

  // ---- v1.8.0: stripInlineMarkup & Real AÖF PDF underline extraction ----
  assert.strictEqual(
    parser.stripInlineMarkup('Hangisi <b><u>değildir</u></b>? <script>alert(1)</script>'),
    'Hangisi değildir? <script>alert(1)</script>',
    'stripInlineMarkup strips ONLY <u> and <b> tags'
  );

  // Synthetic PDF with underlined word via MuPDF PDFWriter / real PDF check if present
  const sampleAof = 'C:/Users/Onur/.gemini/antigravity/brain/23459a0c-439e-4714-99f5-6fddd5786cba/.user_uploaded/media_1797585087040_9eb205a6.pdf';
  if (fs.existsSync(sampleAof)) {
    const aofRes = await parser.parsePdfDocument(fs.readFileSync(sampleAof), 'IYS.pdf');
    assert.strictEqual(aofRes.booklets.length, 2, 'AÖF PDF splits into A & B booklets');
    assert.strictEqual(aofRes.booklets[0].questions.length, 20, 'A Grubu has 20 questions');
    const q6 = aofRes.booklets[0].questions.find((x) => x.number === 6);
    const q8 = aofRes.booklets[0].questions.find((x) => x.number === 8);
    assert.ok(q6.text.includes('<u>yer almaz</u>'), 'Q6 preserves multi-word underline <u>yer almaz</u>');
    assert.ok(q8.text.includes('<u>değildir</u>'), 'Q8 preserves underline <u>değildir</u>');
  }

  // ---- v1.8.0: Safe RichQuestionText AST parser (NO XSS, nested <b><u>, unclosed tags) ----
  const richSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'RichQuestionText.jsx'), 'utf8');
  assert.ok(!/dangerouslySetInnerHTML\s*=/.test(richSrc), 'RichQuestionText NEVER uses dangerouslySetInnerHTML');
  // Extract parseSafeInlineNodes cleanly for direct unit test
  const fnMatch = richSrc.match(/export function parseSafeInlineNodes[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'parseSafeInlineNodes exported');
  const parseSafeInlineNodes = new Function(`${fnMatch[0].replace('export ', '')}; return parseSafeInlineNodes;`)();

  const nestedNodes = parseSafeInlineNodes('Hangisi <b><u>değildir</u></b>?');
  assert.strictEqual(nestedNodes.length, 3);
  assert.strictEqual(nestedNodes[1].type, 'b');
  assert.strictEqual(nestedNodes[1].children[0].type, 'u');
  assert.strictEqual(nestedNodes[1].children[0].children[0].value, 'değildir');

  const xssNodes = parseSafeInlineNodes('Test <img src=x onerror=alert(1)> <u>ok</u> <script>evil()</script>');
  const flatTypes = [];
  const collectTypes = (arr) => {
    for (const n of arr) {
      flatTypes.push(n.type);
      if (n.children) collectTypes(n.children);
    }
  };
  collectTypes(xssNodes);
  assert.ok(flatTypes.every((tp) => tp === 'text' || tp === 'u' || tp === 'b'), 'Only text/u/b AST nodes allowed');
  assert.ok(
    xssNodes.some((n) => n.type === 'text' && n.value.includes('<img src=x onerror=alert(1)>')),
    'Disallowed HTML tags stay escaped plain text'
  );

  const unclosedNodes = parseSafeInlineNodes('Start <u>unclosed bold <b>text');
  assert.strictEqual(unclosedNodes[1].type, 'u', 'Unclosed <u> degrades gracefully without throwing');

  console.log('ALL PARSER + v1.8.0 TESTS PASSED: MuPDF, underlines, Turkish glyph repair, RichQuestionText XSS/nesting, AÖF 2-col + watermark + horizontal table + A/B booklets + cancelled Qs + rescan');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

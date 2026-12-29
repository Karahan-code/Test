'use strict';
/**
 * Coordinate-aware offline PDF -> Quiz parser powered by MuPDF (WASM).
 *
 * Features:
 *  - Primary & mandatory MuPDF WASM extractor (page.toStructuredText("preserve-whitespace"))
 *    preventing pdfjs-dist Form XObject subset font /ToUnicode collisions (e.g., ArialTurkish).
 *  - Watermark removal (rotated line direction + abnormally large font sizes > 16pt).
 *  - Top/bottom margin, copyright boilerplate, and repeating header/footer filtering.
 *  - Automatic two-column gutter detection & independent column reading order.
 *  - Horizontal two-row answer key tables (x-aligned) + classic key formats.
 *  - Multi-booklet (A Grubu / B Grubu) detection & splitting.
 *  - Multi-line itemized stem preservation (I., II., III., IV., paragraph gaps, bold transitions).
 *  - Image-based question detection + garbled CID-shifted option sanity detector.
 */

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

const PAIR_SRC = '(\\d{1,3})\\s*[-.):=\\u2013]?\\s*\\(?([A-Ea-e])\\)?(?![A-Za-z\\u00C0-\\u024F])';

const KEY_HEADER_RE =
  /(?:answer\s*key|answers?|correct\s*answers?|solutions?|cevap\s*anahtar[ıi]|cevaplar|do[ğg]ru\s*cevaplar|yan[ıi]t\s*anahtar[ıi]|yan[ıi]tlar)/i;

const KEY_LINE_RE =
  /^\s*(?:(?:[A-D]\s*(?:grubu|kitap[çc][ıi][ğg][ıi])|booklet\s*[A-D])\s*[-–:]?\s*)?(?:answer\s*key|answers?|correct\s*answers?|solutions?|cevap\s*anahtar[ıi]|cevaplar|do[ğg]ru\s*cevaplar|yan[ıi]t\s*anahtar[ıi]|yan[ıi]tlar)\s*[:\-]?\s*(.*)$/i;

const BOILERPLATE_PATTERNS = [
  /aosdestek/i,
  /anadolu\.edu\.tr/i,
  /her\s+hakk[ıi]\s+sakl[ıi]d[ıi]r/i,
  /kopya\s+edilmesi/i,
  /foto[ğg]raflar[ıi]n[ıi]n\s+[çc]ekilmesi/i,
  /[çc]o[ğg]alt[ıi]lmas[ıi]\s+ya\s+da\s+kullan[ıi]lmas[ıi]/i,
  /cezai\s+sorumlulu[ğg]u/i,
  /mali\s+k[üu]lfeti/i,
  /anadolu\s+[üu]niversitesi\s+taraf[ıi]ndan\s+haz[ıi]rlanm[ıi][şs]/i,
  /anadolu\s+[üu]niversitesi\s+a[çc][ıi]k[öo][ğg]retim\s+sistemi/i,
  /^\s*(?:page|sayfa)\s+\d+(?:\s*(?:\/|of)\s*\d+)?\s*$/i,
  /^\s*-\s*\d+\s*-\s*$/,
  /^\s*\d{1,3}\s*$/,
  /^\s*20\d{2}\s*(?:[-–]\s*20\d{2}\s*)?(?:g[üu]z|bahar|yaz)\s+d[öo]nem/i,
  /^\s*d[öo]nem\s+(?:sonu|aras[ıi])\s+s[ıi]nav[ıi]\s*$/i,
  /^\s*ara\s+s[ıi]nav[ıi]?\s*$/i,
];

const BOOKLET_HINT_RE =
  /(?:\b([A-D])\s*(?:Grubu|Kitap[çc][ıi][ğg][ıi])\b|\bBooklet\s+([A-D])\b|(?:D[ÖO]NEM\s+SONU|ARA\s+SINAV|D[ÖO]NEM[İI])\s*[-–]\s*([A-D])\b)/i;

const IMAGE_CUE_RE =
  /(?:yukar[ıi]daki|a[şs]a[ğg][ıi]daki|yandaki|[şs]ekildeki|verilen)\s+(?:ikon|g[öo]rsel|[şs]ekil|resim|grafik|diyagram|foto[ğg]raf)|(?:above|below|following)\s+(?:icon|image|figure|diagram|picture|chart)/i;

const CANCELLED_Q_RE =
  /(?:bu\s+soru\s+iptal\s+edilmi[şs]tir|soru\s+iptal\s+edilmi[şs]tir|iptal\s+edilen\s+soru|this\s+question\s+(?:has\s+been\s+|was\s+)?cancell?ed)/i;

const ITEM_START_RE = /^(?:(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\s*[.)-]\s+|\d{1,2}\s*[.)-]\s+|[•●▪▸\-–—]\s+)/;

// Strictly CASE-SENSITIVE Turkish capitalized prompt transitions (NEVER lowercase "aşağıdakilerden")
const PROMPT_TRANSITION_RE =
  /^(?:Yukar[ıi]dakilerden|Yukar[ıi]da(?:\s+verilen(?:lere)?)?|Yukar[ıi]daki(?:\s+(?:c[üu]mlede|ifadeler|bilgiler|[öo]nc[üu]ller|maddeler|a[çc][ıi]klama|metinde|par[çc]ada))?|Buna\s+g[öo]re|Bu\s+(?:bilgilere|a[çc][ıi]klamaya|par[çc]aya|metne|verilere|geli[şs]melere)\s+g[öo]re|A[şs]a[ğg][ıi]dakilerden)/;

const PUA_BULLET_RE = /[\uE000-\uF8FF\uFFFD\u25AA\u25AB\u25A0\u25A1\u25CF\u25CB\u25E6\u25FE\u25FD\u2022\u2023\u2043\u2219\u25B8\u25B9]/g;

const FOOTER_LINE_RE =
  /(?:anadolu\s+[üu]niversitesi\s+taraf[ıi]ndan\s+haz[ıi]rlanm[ıi][şs]|her\s+hakk[ıi]\s+sakl[ıi]d[ıi]r|kopya\s+edilmesi|foto[ğg]raflar[ıi]n[ıi]n\s+[çc]ekilmesi|[çc]o[ğg]alt[ıi]lmas[ıi]\s+ya\s+da\s+kullan[ıi]lmas[ıi]|cezai\s+sorumlulu[ğg]u|mali\s+k[üu]lfeti|aosdestek|anadolu\.edu\.tr|^\s*(?:page|sayfa)\s+\d+(?:\s*(?:\/|of)\s*\d+)?\s*$|^\s*-\s*\d{1,3}\s*-\s*$|^\s*\d{1,3}\s*$)/i;

const HEADER_MARGIN_RE = /(?:aosdestek|anadolu\.edu\.tr|^\s*(?:page|sayfa)\s+\d+|^\s*-\s*\d{1,3}\s*-\s*$)/i;

// Common technical / exam acronyms that legitimately have no vowels and >= 5 chars
const KNOWN_ACRONYMS = new Set([
  'HTTPS', 'HTML5', 'XHTML', 'DHTML', 'MSSQL', 'MYSQL', 'NOSQL', 'RDBMS', 'SCORM',
  'SFTP', 'SMTP', 'DHCP', 'CRUD', 'MVVM', 'GDPR', 'KVKK', 'TBMM', 'OSYM', 'KPSS',
  'WSDL', 'XSLT', 'XPATH', 'VLAN', 'WLAN', 'CSRF', 'DDOS', 'MITM', 'NTLM', 'LDAP',
  'SAML', 'CMYK', 'WCAG', 'NVME', 'HDMI', 'VRAM', 'PBKDF', 'BCRYPT', 'SCRYPT',
  'XMLHTTP', 'TCP/IP', 'HTTPS/SSL',
]);

// ---------------------------------------------------------------------------
// Inline Markup Stripping, Turkish Encoding Repair & Formatting
// ---------------------------------------------------------------------------

/** Strips ONLY safe inline formatting tags (<u>, </u>, <b>, </b>) while keeping text intact. */
function stripInlineMarkup(text) {
  return String(text || '').replace(/<\/?(?:u|b)>/gi, '');
}

const DOUBLE_UTF8_TURKISH_PAIRS = [
  ['Ä±', 'ı'],
  ['Ä°', 'İ'],
  ['ÅŸ', 'ş'],
  ['Åž', 'Ş'],
  ['ÄŸ', 'ğ'],
  ['Äž', 'Ğ'],
  ['Ã§', 'ç'],
  ['Ã‡', 'Ç'],
  ['Ã¶', 'ö'],
  ['Ã–', 'Ö'],
  ['Ã¼', 'ü'],
  ['Ãœ', 'Ü'],
  ['â€™', "'"],
  ['â€˜', "'"],
  ['â€œ', '“'],
  ['â€\u009d', '”'],
  ['â€“', '–'],
  ['â€”', '—'],
];

const WIN1252_TO_WIN1254_MAP = {
  ý: 'ı',
  Ý: 'İ',
  þ: 'ş',
  Þ: 'Ş',
  ð: 'ğ',
  Ð: 'Ğ',
};

const COMBINING_TURKISH_PAIRS = [
  [/g\u0306/g, 'ğ'],
  [/G\u0306/g, 'Ğ'],
  [/s[\u0327\u0326]/g, 'ş'],
  [/S[\u0327\u0326]/g, 'Ş'],
  [/c[\u0327\u0326]/g, 'ç'],
  [/C[\u0327\u0326]/g, 'Ç'],
  [/o\u0308/g, 'ö'],
  [/O\u0308/g, 'Ö'],
  [/u\u0308/g, 'ü'],
  [/U\u0308/g, 'Ü'],
  [/I\u0307/g, 'İ'],
  [/i\u0307/g, 'i'],
];

const SUSPICIOUS_TURKISH_ENCODING_RE = /[ýÝþÞðÐ]|Ä[±°Ÿž]|Å[Ÿž]|Ã[§‡¶–¼œ]|\uFFFD/;

/**
 * Context-aware Turkish character hygiene & encoding repair:
 *  1. Normalizes Unicode to NFC and folds explicit combining diacritics (g\u0306 -> ğ, s\u0326 -> ş, I\u0307 -> İ).
 *  2. Fixes double-encoded UTF-8 mojibake (Ä± -> ı, ÅŸ -> ş, ÄŸ -> ğ, Ã§ -> ç, etc.).
 *  3. Fixes Windows-1252/ISO-8859-1 <-> Windows-1254 swaps (ý/Ý/þ/Þ/ð/Ð -> ı/İ/ş/Ş/ğ/Ğ)
 *     when Turkish cues or a Turkish PDF font (e.g., ArialTurkish) are detected.
 */
function repairTurkishGlyphs(input, { forceTurkish = false } = {}) {
  if (!input) return '';
  let s = String(input);

  // Explicit combining-diacritic folding (covers comma-below s\u0326 and decomposed pairs)
  for (const [re, rep] of COMBINING_TURKISH_PAIRS) {
    s = s.replace(re, rep);
  }
  s = s.normalize('NFC');

  // Double-encoded UTF-8 mojibake repair (unambiguous byte sequences)
  if (/[ÄÅÃâ]/.test(s)) {
    for (const [bad, good] of DOUBLE_UTF8_TURKISH_PAIRS) {
      if (s.includes(bad)) s = s.split(bad).join(good);
    }
  }

  // Context-aware Windows-1252 <-> Windows-1254 swap repair
  if (/[ýÝþÞðÐ]/.test(s)) {
    const hasTurkishCue =
      forceTurkish ||
      /[çğıişÇĞİŞ]/.test(s) ||
      /\b(?:a[þş]a[ðğ][ýı]dakilerden|hangisidir|hangileri|do[ðğ]rudur|yanl[ýı][þş]t[ýı]r|yukar[ýı]daki|de[ðğ]ildir|cevap|soru|grubu|d[öo]nem|s[ýı]nav[ýı]|i[çc]erik|y[öo]netim)\b/i.test(s) ||
      /(?:d[ýı]r|t[ýı]r|m[ýı][þş]|l[ýı]k|l[ýı][ðğ][ýı]|s[ýı]n[ýı]f|a[þş]a[ðğ][ýı]|y[ýı]l[ýı])\b/i.test(s) ||
      /\bÝ[a-zçğıöşü]/.test(s);

    if (hasTurkishCue) {
      s = s.replace(/[ýÝþÞðÐ]/g, (ch) => WIN1252_TO_WIN1254_MAP[ch] || ch);
    }
  }

  return s.normalize('NFC');
}

function hasSuspiciousTurkishEncoding(text) {
  return SUSPICIOUS_TURKISH_ENCODING_RE.test(stripInlineMarkup(text));
}

function normalizeItemStr(raw, { forceTurkish = false } = {}) {
  const cleaned = String(raw || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u0000\u200b\ufeff]/g, '')
    .replace(PUA_BULLET_RE, '• ');
  return repairTurkishGlyphs(cleaned, { forceTurkish });
}

function normalizeText(text, { forceTurkish = false } = {}) {
  return repairTurkishGlyphs(
    String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/[\u0000\u200b\ufeff]/g, '')
      .replace(PUA_BULLET_RE, '• '),
    { forceTurkish }
  )
    .split('\n')
    .filter((ln) => !isBoilerplateLine(ln))
    .join('\n');
}

function isBoilerplateLine(ln) {
  const s = stripInlineMarkup(ln).trim();
  if (!s) return false;
  return BOILERPLATE_PATTERNS.some((re) => re.test(s));
}

function detectBookletCode(text) {
  const m = String(text || '').match(BOOKLET_HINT_RE);
  if (!m) return null;
  return (m[1] || m[2] || m[3] || '').toUpperCase() || null;
}

function formatBookletLabel(code, idx, isTurkish) {
  if (code) return isTurkish ? `${code} Grubu` : `Booklet ${code}`;
  return isTurkish ? `Bölüm ${idx + 1}` : `Group ${idx + 1}`;
}

function looksTurkish(text) {
  return /[çğıöşüÇĞİÖŞÜ]|\b(?:aşağıdakilerden|hangisidir|cevap|soru|grubu|dönem)\b/i.test(text || '');
}

function median(nums) {
  if (!nums.length) return 10;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Formats question stems so itemized lists (I., II., III., IV.) and final question prompts
 * stay readable line-by-line rather than collapsing into a single flat paragraph.
 * Safe to run on both Local and Smart AI extracted question stems.
 */
function formatQuestionStem(rawStem) {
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

  // 0. Ensure every bullet item starts cleanly on its own line
  s = s.replace(/([^\n])\s*(•\s+)/g, '$1\n• ');

  // 1. If the stem contains "I. ..." (Roman itemized statements), split any inline II. / III. / IV. / V. / VI. onto new lines
  if (/(?:^|\n|\s)I\.\s+\S/.test(s)) {
    s = s.replace(/([^\n])\s+(II|III|IV|V|VI)\.\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü0-9"“'‘])/g, '$1\n$2. ');
    s = s.replace(/([.:])\s+(I\.\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü]))/g, '$1\n$2');
  }

  // 2. On the last Roman-numeral (when 2+ Roman items exist) or bullet item line, separate any trailing question sentence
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

  // 3. Strictly CASE-SENSITIVE capitalized sentence-initial Turkish prompt transitions ONLY after terminal punctuation
  const capTransition =
    '(?:Yukar[ıi]dakilerden|Yukar[ıi]da(?:\\s+verilen(?:lere)?)?|Yukar[ıi]daki(?:\\s+(?:c[üu]mlede|ifadeler|bilgiler|[öo]nc[üu]ller|maddeler|a[çc][ıi]klama|metinde|par[çc]ada))?|Buna\\s+g[öo]re|Bu\\s+(?:bilgilere|a[çc][ıi]klamaya|par[çc]aya|metne|verilere|geli[şs]melere)\\s+g[öo]re|A[şs]a[ğg][ıi]dakilerden)';
  s = s.replace(new RegExp(`([.?!:”"])\\s+(${capTransition})`, 'g'), '$1\n\n$2');
  s = s.replace(new RegExp(`([.?!:”"])\\n(${capTransition})`, 'g'), '$1\n\n$2');

  // Merge adjacent underline runs separated only by spaces (e.g., cross-line "<u>yer</u> <u>almaz</u>")
  s = s.replace(/<\/u>([ \t]+)<u>/g, '$1');

  return s.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Garbled CID-shifted option sanity detector.
 * Catches strings like "TJRUQFYJX" (Templates), "KF^SFP PTI" (Kaynak kod), "X^XYJR", etc.
 * while ignoring real acronyms (HTTPS, HTML, CSS, CMS, SQL, PHP, İYS, etc.) and Roman numerals.
 */
function isGarbledText(text) {
  const s = stripInlineMarkup(text).trim();
  if (!s) return false;

  // Unresolved Turkish encoding corruption (mojibake / Win1252-1254 / replacement char)
  if (hasSuspiciousTurkishEncoding(s)) return true;

  // Embedded CID-shift ASCII punctuation inside uppercase words: e.g. KF^SFP, X^XYJR, K[Q
  if (/(?:^|\s)[A-Z]*[\^`\[\]\\][A-Z]+|(?:^|\s)[A-Z]+[\^`\[\]\\][A-Z]*/.test(s)) {
    return true;
  }

  const tokens = s.split(/\s+/);
  for (const rawTok of tokens) {
    const tok = rawTok.replace(/^[,.:;()"'“”‘’]+|[,.:;()"'“”‘’]+$/g, '');
    if (tok.length < 5) continue;
    // Skip known technical acronyms and Roman numeral chains
    if (KNOWN_ACRONYMS.has(tok.toUpperCase())) continue;
    if (/^[IVX]+$/.test(tok)) continue;
    // Must be an ALL-CAPS ASCII token (CID -27 shift of lowercase a-z maps into F-Z + [\]^_)
    if (!/^[A-Z[\]^_]+$/.test(tok)) continue;

    // 1. Zero vowels for length >= 5 (e.g. "KFXPQ", "TJRQF")
    if (!/[AEIOU]/.test(tok)) return true;

    // 2. Long all-caps token (>= 6 chars) with NO 'A' and NO 'E' (which CID -27 never produces!)
    //    AND 4+ consecutive consonants (e.g. "TJRUQFYJX" -> has "QFYJX" and no A/E!)
    if (tok.length >= 6 && !/[AE]/.test(tok) && /[BCDFGHJKLMNPQRSTVWXYZ]{4,}/.test(tok)) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Primary & Mandatory MuPDF (WASM) Loader (dev & app.asar.unpacked safe)
// ---------------------------------------------------------------------------

let mupdfPromise = null;
async function loadMupdf() {
  if (!mupdfPromise) {
    mupdfPromise = (async () => {
      const rel = path.join('node_modules', 'mupdf', 'dist', 'mupdf.js');
      const localPath = path.join(__dirname, '..', rel);
      const candidates = [
        process.resourcesPath ? path.join(process.resourcesPath, 'app.asar.unpacked', rel) : '',
        localPath.replace(/([\\/])app\.asar([\\/])/i, '$1app.asar.unpacked$2'),
        localPath,
      ].filter(Boolean);

      for (const p of candidates) {
        if (fs.existsSync(p)) {
          return await import(pathToFileURL(p).href);
        }
      }
      return await import('mupdf');
    })().catch((err) => {
      mupdfPromise = null;
      console.error('[parser] Mandatory MuPDF WASM engine failed to load:', err);
      throw new Error(`MuPDF failed to load: ${err.message || err}`);
    });
  }
  return mupdfPromise;
}

/**
 * Walks drawn vector paths on a MuPDF page (`strokePath` and `fillPath`) to extract
 * thin horizontal underline segments in MuPDF top-down page coordinates (relative to page x0, y0).
 * Excludes full-width dividers, table/box borders (paths with vertical-joined edges), and thick rules.
 */
function extractPageUnderlineSegments(page, mupdf) {
  const [pageX0, pageY0, pageX1] = page.getBounds();
  const pageWidth = pageX1 - pageX0;
  const maxLen = Math.min(220, pageWidth * 0.48);
  const segments = [];

  const xform = (ctm, x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];

  const collectPathSubpaths = (pathObj, ctm) => {
    const subpaths = [];
    let cur = null;
    try {
      pathObj.walk({
        moveTo(x, y) {
          const pt = xform(ctm, x, y);
          cur = { pts: [pt], segs: [], hasCurve: false };
          subpaths.push(cur);
        },
        lineTo(x, y) {
          if (!cur) return;
          const pt = xform(ctm, x, y);
          const prev = cur.pts[cur.pts.length - 1];
          cur.segs.push([prev[0], prev[1], pt[0], pt[1]]);
          cur.pts.push(pt);
        },
        curveTo(x1, y1, x2, y2, x3, y3) {
          if (!cur) return;
          cur.hasCurve = true;
          const pt = xform(ctm, x3, y3);
          cur.pts.push(pt);
        },
        closePath() {
          if (!cur || cur.pts.length < 2) return;
          const first = cur.pts[0];
          const last = cur.pts[cur.pts.length - 1];
          if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 0.01) {
            cur.segs.push([last[0], last[1], first[0], first[1]]);
          }
        },
      });
    } catch {
      /* fallback handled by caller */
    }
    return subpaths;
  };

  let dev = null;
  try {
    dev = new mupdf.Device({
      strokePath(pathObj, stroke, ctm) {
        const lw = typeof stroke?.getLineWidth === 'function' ? Number(stroke.getLineWidth()) : 1;
        // Effective scaled stroke thickness
        const scaleY = Math.hypot(ctm[2], ctm[3]) || 1;
        if (lw * scaleY > 2.5) return;

        const subpaths = collectPathSubpaths(pathObj, ctm);
        for (const sp of subpaths) {
          if (sp.hasCurve || !sp.segs.length) continue;
          const horiz = [];
          const verts = [];
          for (const [ax, ay, bx, by] of sp.segs) {
            const dx = Math.abs(bx - ax);
            const dy = Math.abs(by - ay);
            if (dy <= 1.5 && dx >= 6 && dx <= maxLen) {
              horiz.push({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), y: (ay + by) / 2 });
            } else if (dy > 2.5) {
              verts.push([ax, ay, bx, by]);
            }
          }
          // Reject horizontal segments that connect to a vertical edge (box/table border)
          for (const h of horiz) {
            const touchesVert = verts.some(
              ([ax, ay, bx, by]) =>
                (Math.hypot(ax - h.x0, ay - h.y) <= 3 ||
                  Math.hypot(bx - h.x0, by - h.y) <= 3 ||
                  Math.hypot(ax - h.x1, ay - h.y) <= 3 ||
                  Math.hypot(bx - h.x1, by - h.y) <= 3)
            );
            if (!touchesVert) {
              segments.push({ x0: h.x0 - pageX0, x1: h.x1 - pageX0, y: h.y - pageY0 });
            }
          }
        }
      },
      fillPath(pathObj, _evenOdd, ctm) {
        const subpaths = collectPathSubpaths(pathObj, ctm);
        if (subpaths.length) {
          for (const sp of subpaths) {
            if (sp.hasCurve || sp.pts.length < 3) continue;
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const [px, py] of sp.pts) {
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
              if (py < minY) minY = py;
              if (py > maxY) maxY = py;
            }
            const w = maxX - minX;
            const h = maxY - minY;
            if (h > 0 && h <= 2.5 && w >= 6 && w <= maxLen) {
              segments.push({ x0: minX - pageX0, x1: maxX - pageX0, y: (minY + maxY) / 2 - pageY0 });
            }
          }
        } else {
          // Fallback to path bounds if walk yielded nothing
          try {
            const b = pathObj.getBounds(null, ctm);
            const w = b[2] - b[0];
            const h = b[3] - b[1];
            if (h > 0 && h <= 2.5 && w >= 6 && w <= maxLen) {
              segments.push({ x0: b[0] - pageX0, x1: b[2] - pageX0, y: (b[1] + b[3]) / 2 - pageY0 });
            }
          } catch {
            /* ignore */
          }
        }
      },
    });
    page.run(dev, mupdf.Matrix.identity);
  } catch {
    return [];
  } finally {
    if (dev) {
      try {
        if (typeof dev.close === 'function') dev.close();
      } catch {
        /* ignore */
      }
      try {
        if (typeof dev.destroy === 'function') dev.destroy();
      } catch {
        /* ignore */
      }
    }
  }

  return segments;
}

/**
 * Formats an array of `{ ch, ul }` span chars into a clean string wrapping contiguous
 * underlined runs in `<u>...</u>` (bridging single spaces inside underlined phrases).
 */
function formatSpanCharsWithUnderlines(charEntries) {
  if (!charEntries.length) return '';
  if (!charEntries.some((e) => e.ul)) {
    return charEntries.map((e) => e.ch).join('');
  }
  // Bridge single spaces sitting directly between two underlined characters
  const flags = charEntries.map((e) => !!e.ul);
  for (let i = 1; i < charEntries.length - 1; i++) {
    if (!flags[i] && charEntries[i].ch === ' ' && flags[i - 1] && flags[i + 1]) {
      flags[i] = true;
    }
  }
  let out = '';
  let inU = false;
  for (let i = 0; i < charEntries.length; i++) {
    const wantU = flags[i];
    if (wantU && !inU) {
      out += '<u>';
      inU = true;
    } else if (!wantU && inU) {
      out += '</u>';
      inU = false;
    }
    out += charEntries[i].ch;
  }
  if (inU) out += '</u>';
  return out.replace(/<\/u>(\s+)<u>/g, '$1');
}

/**
 * Extracts coordinate-aware text spans, vector underlines (`<u>...</u>`), & image flags
 * for every page using MuPDF WASM.
 * Uses page.toStructuredText("preserve-whitespace,preserve-images") so each Form XObject's
 * /ToUnicode CMap is respected cleanly (fixes ArialTurkish CID-shift corruption).
 *
 * Coordinates are converted to PDF bottom-up (y = 0 at bottom, y = pageHeight at top).
 */
async function extractPdfPages(buffer, { signal, onProgress } = {}) {
  const mupdf = await loadMupdf();
  const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
  const numPages = doc.countPages();
  const pages = [];

  try {
    for (let p = 0; p < numPages; p++) {
      if (signal?.aborted) throw new Error('Cancelled');
      if (typeof onProgress === 'function') {
        onProgress({ stage: 'reading', current: p + 1, total: numPages });
      }
      // Yield to event loop between pages so UI never freezes during large PDF imports
      if (p > 0) await new Promise((r) => setImmediate(r));

      const page = doc.loadPage(p);
      let st = null;
      try {
        const [x0, y0, x1, y1] = page.getBounds();
        const pageWidth = x1 - x0;
        const pageHeight = y1 - y0;
        const underlineSegments = extractPageUnderlineSegments(page, mupdf);

        st = page.toStructuredText('preserve-whitespace,preserve-images');
        const rawItems = [];
        let hasImages = false;

        let lineRotated = false;
        let span = null;

        const isCharUnderlined = (c, left, right, baselineTopY, fontSize) => {
          if (!underlineSegments.length || !c || /\s/.test(c)) return false;
          const cw = Math.max(0.5, right - left);
          const maxDy = fontSize * 0.45;
          for (let i = 0; i < underlineSegments.length; i++) {
            const seg = underlineSegments[i];
            const dy = seg.y - baselineTopY;
            if (dy < 0 || dy > maxDy) continue;
            const overlap = Math.min(right, seg.x1) - Math.max(left, seg.x0);
            if (overlap / cw >= 0.55) return true;
          }
          return false;
        };

        const flushSpan = () => {
          if (!span) return;
          const joined = formatSpanCharsWithUnderlines(span.chars);
          const str = normalizeItemStr(joined, { forceTurkish: span.turkishFont });
          if (stripInlineMarkup(str).trim()) {
            const width = Math.max(1, span.maxX - span.minX);
            rawItems.push({
              str,
              x: span.minX,
              y: span.ySum / span.count,
              width,
              height: span.fontSize,
              fontSize: span.fontSize,
              isBold: span.boldCount > span.count / 2,
              rotated: span.rotated,
            });
          }
          span = null;
        };

        st.walk({
          beginLine(_bbox, _wmode, dir) {
            flushSpan();
            // Horizontal LTR text has dir ≈ [1, 0]. Tilted/diagonal watermarks have |dir[1]| > 0.1.
            const dx = dir ? dir[0] : 1;
            const dy = dir ? dir[1] : 0;
            lineRotated = Math.abs(dy) > 0.1 || Math.abs(dx) < 0.85;
          },
          endLine() {
            flushSpan();
          },
          onChar(c, origin, font, size, quad) {
            if (!c) return;
            const fontSize = Number(size) > 0 ? Number(size) : 10;
            const left = Math.min(quad[0], quad[4]) - x0;
            const right = Math.max(quad[2], quad[6]) - x0;
            const baselineTopY = origin[1] - y0;
            const pdfY = pageHeight - baselineTopY;
            const fontName = font?.getName?.() || '';
            const isBold = Boolean(font?.isBold?.() || /bold|black|heavy|demi/i.test(fontName));
            const turkishFont = /turk|tur$/i.test(fontName);
            const ul = !lineRotated && isCharUnderlined(c, left, right, baselineTopY, fontSize);

            if (!span) {
              span = {
                chars: [{ ch: c, ul }],
                minX: left,
                maxX: Math.max(right, left + fontSize * 0.25),
                ySum: pdfY,
                count: 1,
                fontSize,
                boldCount: isBold ? 1 : 0,
                turkishFont,
                rotated: lineRotated,
                lastChar: c,
              };
              return;
            }

            const gap = left - span.maxX;
            const bigGap = gap > Math.max(fontSize * 0.85, 6);
            const sizeJump = Math.abs(fontSize - span.fontSize) > 2.5;
            const yJump = Math.abs(pdfY - span.ySum / span.count) > 4;

            if (bigGap || sizeJump || yJump) {
              flushSpan();
              span = {
                chars: [{ ch: c, ul }],
                minX: left,
                maxX: Math.max(right, left + fontSize * 0.25),
                ySum: pdfY,
                count: 1,
                fontSize,
                boldCount: isBold ? 1 : 0,
                turkishFont,
                rotated: lineRotated,
                lastChar: c,
              };
              return;
            }

            // Insert space if there is a visible inter-word gap and neither side is already whitespace
            if (gap > Math.max(1.2, fontSize * 0.16) && !/\s/.test(span.lastChar) && !/\s/.test(c)) {
              span.chars.push({ ch: ' ', ul: false });
            }
            span.chars.push({ ch: c, ul });
            span.minX = Math.min(span.minX, left);
            span.maxX = Math.max(span.maxX, right);
            span.ySum += pdfY;
            span.count++;
            if (isBold) span.boldCount++;
            if (turkishFont) span.turkishFont = true;
            span.lastChar = c;
          },
          onImageBlock() {
            hasImages = true;
          },
        });
        flushSpan();

        pages.push({ pageNum: p + 1, pageWidth, pageHeight, rawItems, hasImages });
      } finally {
        if (st && typeof st.destroy === 'function') st.destroy();
        if (page && typeof page.destroy === 'function') page.destroy();
      }
    }
  } finally {
    if (doc && typeof doc.destroy === 'function') doc.destroy();
  }

  return pages;
}

// ---------------------------------------------------------------------------
// Filtering watermarks, margins, headers & footers
// ---------------------------------------------------------------------------

function computeBodyFontSize(pages) {
  const sizes = [];
  for (const pg of pages) {
    for (const it of pg.rawItems) {
      if (it.rotated) continue;
      if (it.y > pg.pageHeight - 55 || it.y < 60) continue;
      if (it.fontSize > 4 && it.fontSize < 30) sizes.push(it.fontSize);
    }
  }
  return sizes.length ? median(sizes) : 10;
}

/**
 * Groups items into horizontal lines by y baseline (tolerance ±3pt), sorted top->bottom, left->right.
 * Preserves actual word spacing using x gaps and tracks line bold ratio & y baseline.
 */
function buildLines(items, yTol = 3) {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of sorted) {
    let best = null;
    let bestDist = yTol + 0.001;
    for (const ln of lines) {
      const dist = Math.abs(ln.y - it.y);
      if (dist <= yTol && dist < bestDist) {
        best = ln;
        bestDist = dist;
      }
    }
    if (best) {
      best.items.push(it);
      best.y = (best.y * (best.items.length - 1) + it.y) / best.items.length;
    } else {
      lines.push({ y: it.y, items: [it] });
    }
  }

  lines.sort((a, b) => b.y - a.y);

  return lines.map((ln) => {
    ln.items.sort((a, b) => a.x - b.x);
    let text = '';
    let prevEnd = null;
    let prevFont = 10;
    let minX = Infinity;
    let maxX = -Infinity;
    let boldChars = 0;
    let totalChars = 0;
    for (const it of ln.items) {
      minX = Math.min(minX, it.x);
      maxX = Math.max(maxX, it.x + it.width);
      const len = it.str.trim().length;
      totalChars += len;
      if (it.isBold) boldChars += len;
      if (prevEnd !== null) {
        const gap = it.x - prevEnd;
        const spaceThresh = Math.max(1.2, Math.min(prevFont, it.fontSize) * 0.16);
        if (gap > spaceThresh && !text.endsWith(' ') && !it.str.startsWith(' ')) {
          text += ' ';
        }
      }
      text += it.str;
      prevEnd = it.x + it.width;
      prevFont = it.fontSize;
    }
    return {
      y: ln.y,
      minX,
      maxX,
      isBold: totalChars > 0 && boldChars / totalChars >= 0.65,
      text: repairTurkishGlyphs(
        text
          .replace(/<\/u>(\s+)<u>/g, '$1')
          .replace(/[ \t]{2,}/g, ' ')
          .trim()
      ),
      items: ln.items,
    };
  });
}

/**
 * Dynamically detects the top y-edge (PDF bottom-up coordinates) of the copyright / page-number
 * footer block on a specific page so bottom-of-column options are NEVER clipped.
 * Returns 0 when no footer is present.
 */
function detectPageFooterTopY(page) {
  const lowBandMaxY = Math.min(130, page.pageHeight * 0.18);
  const lowItems = page.rawItems.filter((it) => !it.rotated && it.y <= lowBandMaxY);
  if (!lowItems.length) return 0;

  const lowLines = buildLines(lowItems, 3.5);
  let footerTopY = 0;
  for (const ln of lowLines) {
    // Never treat an option line (A) ... E)) or question start as footer!
    if (/^\s*(?:\([A-Ea-e]\)|[A-Ea-e][.)])\s*/.test(ln.text)) continue;
    if (/^\s*\d{1,3}\s*[.)]\s+\S/.test(ln.text)) continue;
    if (FOOTER_LINE_RE.test(ln.text)) {
      const maxFs = Math.max(...ln.items.map((x) => x.fontSize || 8));
      // Keep ALL body text down to 2pt above the footer block
      footerTopY = Math.max(footerTopY, ln.y + maxFs * 0.75 + 2);
    }
  }
  return footerTopY;
}

function filterPageItems(page, bodyFontSize, opts = {}) {
  const maxBodyFont = opts.relaxed ? Math.max(18, bodyFontSize * 1.8) : Math.max(16, bodyFontSize * 1.55);
  const topMarginBand = page.pageHeight - (opts.relaxed ? 40 : 55);
  const footerTopY = detectPageFooterTopY(page);
  const bottomCutoff = footerTopY > 0 ? footerTopY : 4;

  // Detect top-margin header boilerplate lines so only actual margin headers are dropped
  const topMarginLines = buildLines(
    page.rawItems.filter((it) => !it.rotated && it.y > topMarginBand),
    3.5
  );
  const topMarginBoilerplateYs = topMarginLines
    .filter((ln) => HEADER_MARGIN_RE.test(ln.text) || isBoilerplateLine(ln.text) || ln.y > page.pageHeight - 30)
    .map((ln) => ln.y);

  // Pre-build lines in top-right band to identify standalone booklet badge (A/B/C/D NOT followed by ) or option text)
  const topRightLines = buildLines(
    page.rawItems.filter((it) => !it.rotated && it.y > page.pageHeight * 0.75 && it.x > page.pageWidth * 0.68),
    3.5
  );
  const standaloneBadgeItems = new Set();
  for (const ln of topRightLines) {
    if (/^\s*[A-D]\s*$/.test(ln.text)) {
      for (const it of ln.items) standaloneBadgeItems.add(it);
    }
  }

  let bookletHint = null;
  let titleCandidate = '';
  const bodyItems = [];

  for (const it of page.rawItems) {
    if (it.rotated) continue;

    const hint = detectBookletCode(it.str);
    if (hint && !bookletHint) bookletHint = hint;

    // Dynamic footer cutoff — preserves options right above the copyright block
    if (it.y <= bottomCutoff) continue;

    // Top margin boilerplate cutoff (never clips real top questions)
    if (it.y > topMarginBand && topMarginBoilerplateYs.some((ty) => Math.abs(ty - it.y) <= 4.5)) {
      continue;
    }

    // Standalone top-right booklet badge (NOT followed by ")" or option text!)
    if (standaloneBadgeItems.has(it)) {
      if (!bookletHint && /^[A-D]$/.test(it.str.trim())) bookletHint = it.str.trim();
      continue;
    }

    if (it.fontSize > maxBodyFont) {
      if (!bookletHint && /^[A-D]$/.test(it.str.trim()) && it.x > page.pageWidth * 0.7 && it.y > page.pageHeight * 0.75) {
        bookletHint = it.str.trim();
      }
      continue;
    }

    bodyItems.push(it);
  }

  const topBandLines = buildLines(
    bodyItems.filter((it) => it.y > page.pageHeight * 0.8),
    3
  );
  for (const ln of topBandLines) {
    const h = detectBookletCode(ln.text);
    if (h && !bookletHint) bookletHint = h;
    if (
      !titleCandidate &&
      ln.text.length >= 6 &&
      ln.text.length <= 90 &&
      !isBoilerplateLine(ln.text) &&
      !KEY_HEADER_RE.test(ln.text) &&
      !/^\s*\d+\s*[.)-]/.test(ln.text) &&
      !BOOKLET_HINT_RE.test(ln.text) &&
      ln.minX > page.pageWidth * 0.18 &&
      ln.maxX < page.pageWidth * 0.88
    ) {
      titleCandidate = ln.text;
    }
  }

  return { bodyItems, bookletHint, titleCandidate, footerTopY };
}

function findRepeatingHeaderFooterTexts(pageDataList) {
  const counts = new Map();
  for (const pg of pageDataList) {
    const seenOnPage = new Set();
    const lines = buildLines(pg.bodyItems, 3);
    for (const ln of lines) {
      if (ln.y > pg.pageHeight * 0.8 || ln.y < pg.pageHeight * 0.15) {
        const key = ln.text.replace(/\s+/g, ' ').trim();
        if (key && key.length >= 3 && !/^\s*\d+\s*[.)-]\s*\S/.test(key) && !KEY_HEADER_RE.test(key)) {
          seenOnPage.add(key);
        }
      }
    }
    for (const k of seenOnPage) counts.set(k, (counts.get(k) || 0) + 1);
  }
  const repeated = new Set();
  for (const [k, n] of counts.entries()) {
    if (n >= 2) repeated.add(k);
  }
  return repeated;
}

// ---------------------------------------------------------------------------
// Horizontal Answer Key Table Parser (x-coordinate aligned) + classic pairs
// ---------------------------------------------------------------------------

function parsePairs(text) {
  const map = {};
  const re = new RegExp(PAIR_SRC, 'g');
  let m;
  while ((m = re.exec(text))) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 300 && !(n in map)) map[n] = m[2].toUpperCase();
  }
  return map;
}

function lineToPositionedTokens(line) {
  const tokens = [];
  for (const it of line.items) {
    const raw = it.str;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!/\s/.test(trimmed)) {
      tokens.push({ text: trimmed, cx: it.x + it.width / 2, x: it.x, endX: it.x + it.width });
      continue;
    }
    const len = raw.length || 1;
    const re = /\S+/g;
    let m;
    while ((m = re.exec(raw))) {
      const startFrac = m.index / len;
      const endFrac = (m.index + m[0].length) / len;
      const tx = it.x + it.width * startFrac;
      const te = it.x + it.width * endFrac;
      tokens.push({ text: m[0], cx: (tx + te) / 2, x: tx, endX: te });
    }
  }
  tokens.sort((a, b) => a.cx - b.cx);
  return tokens;
}

function parseHorizontalAnswerTable(items) {
  const lines = buildLines(items, 3.5);
  const map = {};
  let tableCount = 0;

  for (let i = 0; i < lines.length - 1; i++) {
    const numTokens = lineToPositionedTokens(lines[i]);
    const nums = numTokens
      .filter((tk) => /^\d{1,3}$/.test(tk.text))
      .map((tk) => ({ n: parseInt(tk.text, 10), cx: tk.cx }))
      .filter((x) => x.n >= 1 && x.n <= 250);

    if (nums.length < 3 || nums.length < numTokens.length * 0.6) continue;
    let increasing = 0;
    for (let k = 1; k < nums.length; k++) {
      if (nums[k].n > nums[k - 1].n && nums[k].n - nums[k - 1].n <= 3) increasing++;
    }
    if (increasing < Math.max(2, Math.floor((nums.length - 1) * 0.7))) continue;

    let matchedRowIdx = -1;
    for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
      const yDist = lines[i].y - lines[j].y;
      if (yDist < 4 || yDist > 48) continue;
      const ansTokens = lineToPositionedTokens(lines[j]);
      const letters = ansTokens
        .filter((tk) => /^[A-Ea-e]$/.test(tk.text))
        .map((tk) => ({ letter: tk.text.toUpperCase(), cx: tk.cx }));
      if (letters.length < 3 || letters.length < ansTokens.length * 0.6) continue;

      const gaps = [];
      for (let k = 1; k < nums.length; k++) {
        const g = nums[k].cx - nums[k - 1].cx;
        if (g > 4) gaps.push(g);
      }
      const colPitch = gaps.length ? median(gaps) : 24;
      const maxXDist = Math.max(14, colPitch * 0.65);

      const pairs = [];
      for (let li = 0; li < letters.length; li++) {
        for (let ni = 0; ni < nums.length; ni++) {
          const d = Math.abs(letters[li].cx - nums[ni].cx);
          if (d <= maxXDist) pairs.push({ li, ni, d });
        }
      }
      pairs.sort((a, b) => a.d - b.d);
      const usedL = new Set();
      const usedN = new Set();
      let matchedHere = 0;
      for (const p of pairs) {
        if (usedL.has(p.li) || usedN.has(p.ni)) continue;
        usedL.add(p.li);
        usedN.add(p.ni);
        map[nums[p.ni].n] = letters[p.li].letter;
        matchedHere++;
      }

      if (matchedHere >= 3) {
        tableCount += matchedHere;
        matchedRowIdx = j;
        break;
      }
    }
    if (matchedRowIdx > i) i = matchedRowIdx;
  }

  return { map, count: tableCount };
}

function analyzeAnswerKeyPage(bodyItems) {
  const lines = buildLines(bodyItems, 3.5);
  const keyHeaderLine = lines.find((ln) => KEY_HEADER_RE.test(ln.text));
  const horiz = parseHorizontalAnswerTable(bodyItems);

  const optionLines = lines.filter((ln) => /^\s*(?:\([A-Ea-e]\)|[A-Ea-e][.)])(?:\s|$)/.test(ln.text)).length;

  if (horiz.count >= 3 && optionLines < 4) {
    const bookletCode = keyHeaderLine ? detectBookletCode(keyHeaderLine.text) : null;
    return {
      isAnswerKeyPage: true,
      key: horiz.map,
      bookletCode,
      headerText: keyHeaderLine?.text || '',
    };
  }

  if (keyHeaderLine && optionLines < 4) {
    const idx = lines.indexOf(keyHeaderLine);
    const tailText = lines
      .slice(idx)
      .map((l) => l.text)
      .join('\n');
    const pairMap = parsePairs(tailText);
    if (Object.keys(pairMap).length >= 1) {
      return {
        isAnswerKeyPage: true,
        key: pairMap,
        bookletCode: detectBookletCode(keyHeaderLine.text),
        headerText: keyHeaderLine.text,
      };
    }
  }

  return { isAnswerKeyPage: false, key: {}, bookletCode: null, headerText: '' };
}

// ---------------------------------------------------------------------------
// Two-Column Detection & Column-First Reading Order with Paragraph Gaps
// ---------------------------------------------------------------------------

function splitTwoColumns(items, pageWidth) {
  if (items.length < 10) {
    return { isTwoCol: false, splitX: null, leftItems: items, rightItems: [], fullWidthHeaderItems: [] };
  }

  const lo = pageWidth * 0.43;
  const hi = pageWidth * 0.57;
  const step = Math.max(1, pageWidth / 300);

  const colItems = items.filter((it) => it.width < pageWidth * 0.48);
  if (colItems.length < 10) {
    return { isTwoCol: false, splitX: null, leftItems: items, rightItems: [], fullWidthHeaderItems: [] };
  }

  const samples = [];
  let minCross = Infinity;
  for (let x = lo; x <= hi; x += step) {
    let cross = 0;
    for (const it of colItems) {
      if (it.x < x && it.x + it.width > x) cross++;
    }
    samples.push({ x, cross });
    if (cross < minCross) minCross = cross;
  }

  const maxAllowedCross = Math.max(1, Math.floor(colItems.length * 0.02));
  if (minCross > maxAllowedCross) {
    return { isTwoCol: false, splitX: null, leftItems: items, rightItems: [], fullWidthHeaderItems: [] };
  }

  let bestStart = null;
  let bestEnd = null;
  let curStart = null;
  const mid = pageWidth * 0.5;

  for (let i = 0; i < samples.length; i++) {
    if (samples[i].cross <= minCross) {
      if (curStart === null) curStart = samples[i].x;
      const curEnd = samples[i].x;
      const curLen = curEnd - curStart;
      const bestLen = bestStart === null ? -1 : bestEnd - bestStart;
      const curMidDist = Math.abs((curStart + curEnd) / 2 - mid);
      const bestMidDist = bestStart === null ? Infinity : Math.abs((bestStart + bestEnd) / 2 - mid);
      if (curLen > bestLen + 0.5 || (Math.abs(curLen - bestLen) <= 0.5 && curMidDist < bestMidDist)) {
        bestStart = curStart;
        bestEnd = curEnd;
      }
    } else {
      curStart = null;
    }
  }

  if (bestStart === null) {
    return { isTwoCol: false, splitX: null, leftItems: items, rightItems: [], fullWidthHeaderItems: [] };
  }

  const splitX = (bestStart + bestEnd) / 2;
  const gutterWidth = bestEnd - bestStart;

  const leftSide = [];
  const rightSide = [];
  const crossing = [];
  for (const it of items) {
    if (it.x + it.width <= splitX + 3) leftSide.push(it);
    else if (it.x >= splitX - 3) rightSide.push(it);
    else crossing.push(it);
  }

  const hasEnoughEachSide = leftSide.length >= 6 && rightSide.length >= 4;
  const totalNonCross = leftSide.length + rightSide.length;
  const crossRatioOk = crossing.length <= Math.max(3, Math.floor(totalNonCross * 0.05));

  if (!hasEnoughEachSide || !crossRatioOk || gutterWidth < 3) {
    return { isTwoCol: false, splitX: null, leftItems: items, rightItems: [], fullWidthHeaderItems: [] };
  }

  const topY = Math.max(...items.map((it) => it.y));
  const fullWidthHeaderItems = [];
  for (const it of crossing) {
    if (it.y > topY - 80) {
      fullWidthHeaderItems.push(it);
    } else if (it.x + it.width / 2 < splitX) {
      leftSide.push(it);
    } else {
      rightSide.push(it);
    }
  }

  return { isTwoCol: true, splitX, leftItems: leftSide, rightItems: rightSide, fullWidthHeaderItems };
}

/**
 * Inserts empty-string paragraph breaks when vertical gap dy > medianLineStep * 1.35
 * or when transitioning from non-bold items / complete sentences into a bold question prompt line.
 * Never breaks mid-sentence before lowercase words like "aşağıdakilerden hangisidir?".
 */
function linesWithParagraphBreaks(lines) {
  if (!lines.length) return [];
  const dys = [];
  for (let i = 1; i < lines.length; i++) {
    const dy = lines[i - 1].y - lines[i].y;
    if (dy > 5 && dy < 24) dys.push(dy);
  }
  const medDy = dys.length ? median(dys) : 13;
  const gapThresh = medDy * 1.35;

  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i];
    if (i > 0) {
      const prev = lines[i - 1];
      const dy = prev.y - cur.y;
      const prevEndsSentence = /[.?!:”"]$/.test(prev.text) || ITEM_START_RE.test(prev.text);
      const curStartsCapital = /^[A-ZÇĞİÖŞÜ0-9"“'‘(•]/.test(cur.text);
      const boldTransition =
        !prev.isBold &&
        cur.isBold &&
        !ITEM_START_RE.test(cur.text) &&
        curStartsCapital &&
        (prevEndsSentence || dy > medDy * 1.15);
      if (dy > gapThresh || boldTransition) {
        out.push('');
      }
    }
    out.push(cur.text);
  }
  return out;
}

function reconstructQuestionPage(page, repeatingHeaders, opts = {}) {
  const yTol = opts.yTol || 3;
  const cleanLineList = (lines) =>
    lines
      .filter((ln) => ln.text && !isBoilerplateLine(ln.text) && !repeatingHeaders.has(ln.text))
      // Only strip standalone A-D badge when in top-right corner, NEVER in body text (could be an option letter!)
      .filter((ln) => !(/^\s*[A-D]\s*$/.test(ln.text) && ln.y > page.pageHeight * 0.78 && ln.minX > page.pageWidth * 0.68));

  const fullLines = buildLines(page.bodyItems, yTol);
  const inlineKeyLine = fullLines.find((ln) => KEY_LINE_RE.test(ln.text));
  let questionItems = page.bodyItems;
  let inlineKey = {};
  let inlineKeyFound = false;

  if (inlineKeyLine) {
    const above = page.bodyItems.filter((it) => it.y > inlineKeyLine.y + 4);
    const below = page.bodyItems.filter((it) => it.y <= inlineKeyLine.y + 4);
    const horiz = parseHorizontalAnswerTable(below);
    const pairMap = parsePairs(
      buildLines(below, yTol)
        .map((l) => l.text)
        .join('\n')
    );
    const merged = horiz.count >= 3 ? horiz.map : pairMap;
    if (Object.keys(merged).length >= 1) {
      questionItems = above;
      inlineKey = merged;
      inlineKeyFound = true;
    }
  }

  const col = splitTwoColumns(questionItems, page.pageWidth);
  let orderedEntries;
  if (col.isTwoCol) {
    const leftLines = linesWithParagraphBreaks(cleanLineList(buildLines(col.leftItems, yTol)));
    const rightLines = linesWithParagraphBreaks(cleanLineList(buildLines(col.rightItems, yTol)));
    orderedEntries = [
      ...leftLines.map((text) => ({ text, col: 'left' })),
      { text: '', col: 'split' },
      ...rightLines.map((text) => ({ text, col: 'right' })),
    ];
  } else {
    const singleLines = linesWithParagraphBreaks(cleanLineList(buildLines(questionItems, yTol)));
    orderedEntries = singleLines.map((text) => ({ text, col: 'full' }));
  }

  return {
    lines: orderedEntries.map((e) => e.text),
    entries: orderedEntries,
    isTwoCol: col.isTwoCol,
    inlineKey,
    inlineKeyFound,
    hasImages: page.hasImages,
    pageNum: page.pageNum || null,
  };
}

// ---------------------------------------------------------------------------
// Question & Option Block Parsing (with multi-line stem preservation)
// ---------------------------------------------------------------------------

const Q_START_RE = /^\s*(?:(?:q|soru|question)\s*)?(\d{1,3})\s*(?:[.):]|-(?=\s*\S{2,}))(?!\d)\s*(.*)$/i;

function splitQuestionsFromLines(taggedLines) {
  const cands = [];
  taggedLines.forEach((entry, i) => {
    const m = entry.text.match(Q_START_RE);
    if (!m) return;
    const num = parseInt(m[1], 10);
    if (num < 1 || num > 250) return;
    cands.push({ i, num, rest: m[2] });
  });

  if (!cands.length) return [];

  const hasOne = cands.some((c) => c.num === 1);
  let accepted = [];
  let expected = hasOne ? 1 : cands[0].num;
  for (const c of cands) {
    if (c.num === expected) {
      accepted.push(c);
      expected++;
    } else if (c.num === expected + 1 && accepted.length >= 1) {
      accepted.push(c);
      expected = c.num + 1;
    }
  }
  if (accepted.length < 2 && cands.length >= 2) accepted = cands;

  return accepted.map((c, idx) => {
    const end = idx + 1 < accepted.length ? accepted[idx + 1].i : taggedLines.length;
    const slice = taggedLines.slice(c.i + 1, end);
    const block = [c.rest, ...slice.map((s) => s.text)].join('\n');
    const hasPageImages = taggedLines[c.i].hasImages || slice.some((s) => s.hasImages);
    const pageSet = new Set();
    if (taggedLines[c.i].pageNum) pageSet.add(taggedLines[c.i].pageNum);
    for (const s of slice) {
      if (s.pageNum) pageSet.add(s.pageNum);
    }
    return {
      number: c.num,
      block,
      hasPageImages,
      pageNums: [...pageSet],
    };
  });
}

const OPT_LINE_RE = /^(\s*(?:\(([A-Ea-e])\)|([A-Ea-e])\s*\)|([A-Ea-e])\.(?=\s|$))\s*)(.*)$/;
const OPT_INLINE_RE = /(^|[\s.?!:])(?:\(([A-Ea-e])\)|([A-Ea-e])[.)])\s+(?=\S)/gm;
const OPT_INLINE_TIGHT_RE = /(^|[\s.?!:])(?:\(([A-Ea-e])\)|([A-Ea-e])\))\s*(?=\S)/gm;

/**
 * Finds the best sequential option chain among detected markers.
 *  - Primarily searches chains starting at 'A' (allowing at most 1 skipped internal letter if 3+ letters match).
 *  - If 'A)' is genuinely missing/unreadable, STILL recovers a 'B..E' (or 'B..D') chain so B)-E)
 *    are cleanly extracted into option cards instead of trapped inside the question stem!
 */
function findBestOptionChain(markers, { allowMissingA = true, minMissingALen = 2 } = {}) {
  const buildFrom = (startIdx, startLetterIdx) => {
    const chain = [markers[startIdx]];
    let expected = startLetterIdx + 1;
    let skipped = 0;
    for (let j = startIdx + 1; j < markers.length && expected < LETTERS.length; j++) {
      const mLetterIdx = LETTERS.indexOf(markers[j].letter);
      if (mLetterIdx === expected) {
        chain.push(markers[j]);
        expected++;
      } else if (mLetterIdx === expected + 1 && skipped === 0 && markers.slice(j).some((x) => x.letter === LETTERS[mLetterIdx])) {
        // Allow 1 skipped slot (e.g., A, B, D, E) only if remaining markers confirm the sequence
        chain.push(markers[j]);
        expected = mLetterIdx + 1;
        skipped++;
      }
    }
    return chain;
  };

  let bestA = [];
  markers.forEach((mk, i) => {
    if (mk.letter !== 'A') return;
    const chain = buildFrom(i, 0);
    if (chain.length > bestA.length) bestA = chain;
  });

  if (bestA.length >= 2) return { chain: bestA, missingA: false };

  // Fallback: recover B) C) D) E) when A) was missing/unreadable
  if (allowMissingA) {
    let bestB = [];
    markers.forEach((mk, i) => {
      if (mk.letter !== 'B') return;
      const chain = buildFrom(i, 1);
      if (chain.length > bestB.length) bestB = chain;
    });
    if (bestB.length >= minMissingALen) {
      return { chain: bestB, missingA: true };
    }
  }

  return { chain: bestA, missingA: false };
}

/**
 * Cleans stem text while preserving real line breaks for itemized lists (I., II., III., IV.,
 * numbered sub-items, bullets) and real paragraph gaps.
 * Strictly case-sensitive on Turkish prompt transitions and ONLY splits after terminal punctuation
 * or itemized lines — NEVER splits mid-sentence before lowercase "aşağıdakilerden hangisidir?".
 */
function cleanStemPreservingStructure(rawStem) {
  const lines = String(rawStem || '').split('\n');
  const out = [];
  let curPara = '';
  let lastWasItem = false;

  const flush = () => {
    if (curPara.trim()) out.push(curPara.replace(/[ \t]{2,}/g, ' ').trim());
    curPara = '';
  };

  for (const raw of lines) {
    const ln = raw.replace(/[ \t]+/g, ' ').trim();
    if (!ln) {
      flush();
      if (out.length && out[out.length - 1] !== '') out.push('');
      lastWasItem = false;
      continue;
    }
    if (ITEM_START_RE.test(ln)) {
      flush();
      curPara = ln;
      lastWasItem = true;
      continue;
    }
    const prevEndedSentence = /[.?!:”"]$/.test(curPara.trim());
    if (PROMPT_TRANSITION_RE.test(ln) && (prevEndedSentence || lastWasItem || !curPara)) {
      flush();
      if (out.length && out[out.length - 1] !== '') out.push('');
      curPara = ln;
      lastWasItem = false;
      continue;
    }
    curPara = curPara ? `${curPara} ${ln}` : ln;
  }
  flush();

  while (out.length && out[0] === '') out.shift();
  while (out.length && out[out.length - 1] === '') out.pop();

  return formatQuestionStem(out.join('\n'));
}

function parseBlock(raw, hasPageImages = false, opts = {}) {
  let text = String(raw || '').replace(/[ \t]+/g, ' ');
  let correct = null;

  // Automatic handling of cancelled exam questions ("Bu soru iptal edilmiştir" / "This question was cancelled")
  if (CANCELLED_Q_RE.test(text)) {
    const isTr = looksTurkish(text) || /iptal/i.test(text);
    const stem = cleanStemPreservingStructure(text) || (isTr ? 'Bu soru iptal edilmiştir.' : 'This question was cancelled.');
    return {
      text: stem,
      options: [
        {
          key: 'A',
          text: isTr
            ? 'Bu soru iptal edilmiştir (Doğru kabul edilir)'
            : 'This question was cancelled (Counted as correct)',
          explanation: '',
        },
      ],
      correct: 'A',
      isCancelled: true,
      hasImage: false,
      possibleOcrError: false,
      missingOptionSlot: false,
    };
  }

  text = text.replace(
    /^\s*(?:answer|ans|correct\s*answer|cevap|do[ğg]ru\s*cevap|do[ğg]ru\s*yan[ıi]t|yan[ıi]t)\s*[:\-]\s*\(?([A-Ea-e])\)?\s*\.?\s*$/gim,
    (_m, l) => {
      correct = l.toUpperCase();
      return '';
    }
  );

  const cleanInline = (s) => s.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();

  // Pass 1: Line-start option markers
  const lines = text.split('\n');
  const lineMarkers = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const m = ln.match(OPT_LINE_RE);
    if (m) {
      const letter = (m[2] || m[3] || m[4]).toUpperCase();
      lineMarkers.push({ letter, start: offset, end: offset + m[1].length, lineIdx: i });
    }
    offset += ln.length + 1;
  }

  let found = findBestOptionChain(lineMarkers, { allowMissingA: true, minMissingALen: 2 });

  // Pass 2: Inline options on the same line (including tight punctuation like "?A)")
  if (found.chain.length < 2) {
    const inlineMarkers = [];
    const re = new RegExp((opts.tightInline ? OPT_INLINE_TIGHT_RE : OPT_INLINE_RE).source, 'gm');
    let m;
    while ((m = re.exec(text))) {
      const letter = (m[2] || m[3]).toUpperCase();
      inlineMarkers.push({ letter, start: m.index + m[1].length, end: re.lastIndex });
    }
    const inlineFound = findBestOptionChain(inlineMarkers, { allowMissingA: true, minMissingALen: 3 });
    if (inlineFound.chain.length >= 2) found = inlineFound;
  }

  // Pass 3: Tight inline fallback even in standard mode if stem looks like it contains trapped B)/C)/D)
  if (found.chain.length < 2 && !opts.tightInline && /[B-E]\)\s*\S/.test(text)) {
    const tightMarkers = [];
    const re = new RegExp(OPT_INLINE_TIGHT_RE.source, 'gm');
    let m;
    while ((m = re.exec(text))) {
      const letter = (m[2] || m[3]).toUpperCase();
      tightMarkers.push({ letter, start: m.index + m[1].length, end: re.lastIndex });
    }
    const tightFound = findBestOptionChain(tightMarkers, { allowMissingA: true, minMissingALen: 3 });
    if (tightFound.chain.length >= 2) found = tightFound;
  }

  const best = found.chain;
  if (best.length < 2) {
    const stem = cleanStemPreservingStructure(text);
    const hasImage = hasPageImages && IMAGE_CUE_RE.test(stem);
    const possibleOcrError = isGarbledText(stem);
    return { text: stem, options: [], correct, hasImage, possibleOcrError, missingOptionSlot: false };
  }

  const stem = cleanStemPreservingStructure(text.slice(0, best[0].start));
  const rawByLetter = new Map();
  best.forEach((mk, k) => {
    rawByLetter.set(mk.letter, cleanInline(text.slice(mk.end, k + 1 < best.length ? best[k + 1].start : text.length)));
  });

  // Build contiguous A..maxLetter options, inserting empty flagged placeholders for any missing slot (e.g. missing A)
  const maxIdx = Math.max(...best.map((mk) => LETTERS.indexOf(mk.letter)));
  const options = [];
  let missingOptionSlot = !!found.missingA;
  for (let idx = 0; idx <= maxIdx; idx++) {
    const key = LETTERS[idx];
    if (rawByLetter.has(key)) {
      options.push({ key, text: rawByLetter.get(key), explanation: '' });
    } else {
      missingOptionSlot = true;
      options.push({ key, text: '', explanation: '', missing: true });
    }
  }

  const hasEmptyOption = options.some((o) => !o.text);
  const hasImage = (hasEmptyOption && !missingOptionSlot) || (hasPageImages && IMAGE_CUE_RE.test(stem));
  const possibleOcrError = isGarbledText(stem) || options.some((o) => isGarbledText(o.text));

  return { text: stem, options, correct, hasImage, possibleOcrError, missingOptionSlot };
}

// ---------------------------------------------------------------------------
// Classic text-only API
// ---------------------------------------------------------------------------

function extractAnswerKey(text) {
  const lines = String(text || '').split('\n');

  for (let i = lines.length - 1; i >= 0; i--) {
    const h = lines[i].match(KEY_LINE_RE);
    if (!h) continue;
    const keyText = [h[1] || '', ...lines.slice(i + 1)].join('\n');
    const pairMap = parsePairs(keyText);
    if (Object.keys(pairMap).length >= 1) {
      return { body: lines.slice(0, i).join('\n'), key: pairMap, hasKey: true };
    }
    const restLines = lines.slice(i + 1).map((l) => l.trim()).filter(Boolean);
    const textHoriz = parsePlainHorizontalKey(restLines);
    if (Object.keys(textHoriz).length >= 3) {
      return { body: lines.slice(0, i).join('\n'), key: textHoriz, hasKey: true };
    }
  }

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
    const pairMap = parsePairs(keyText);
    if (Object.keys(pairMap).length >= 3) {
      return { body: lines.slice(0, start).join('\n'), key: pairMap, hasKey: true };
    }
  }
  return { body: text, key: {}, hasKey: false };
}

function parsePlainHorizontalKey(lines) {
  const map = {};
  for (let i = 0; i < lines.length - 1; i++) {
    const nums = lines[i].split(/\s+/).filter(Boolean);
    const lets = lines[i + 1].split(/\s+/).filter(Boolean);
    if (
      nums.length >= 3 &&
      nums.length === lets.length &&
      nums.every((t) => /^\d{1,3}$/.test(t)) &&
      lets.every((t) => /^[A-Ea-e]$/.test(t))
    ) {
      nums.forEach((n, idx) => {
        map[parseInt(n, 10)] = lets[idx].toUpperCase();
      });
      i++;
    }
  }
  return map;
}

function computeBookletWarnings(questions, hasKeyFlag) {
  const warnings = [];
  const noOpts = questions.filter((q) => !q.isCancelled && q.options.length < 2).length;
  const noKey = questions.filter((q) => !q.correct).length;
  const imgCount = questions.filter((q) => q.hasImage).length;
  const ocrCount = questions.filter((q) => q.possibleOcrError).length;
  if (!questions.length) warnings.push('no_questions');
  if (noOpts) warnings.push({ code: 'no_options', n: noOpts });
  if (questions.length && !hasKeyFlag && noKey) warnings.push({ code: 'no_key', n: noKey });
  else if (noKey) warnings.push({ code: 'missing_correct', n: noKey });
  if (imgCount) warnings.push({ code: 'has_images', n: imgCount });
  if (ocrCount) warnings.push({ code: 'ocr_error', n: ocrCount });
  return warnings;
}

function buildQuestionsFromTaggedLines(taggedLines, keyMap, hasKeyFlag) {
  const blocks = splitQuestionsFromLines(taggedLines);
  const questions = blocks.map((b) => {
    const p = parseBlock(b.block, b.hasPageImages);
    let correct = p.isCancelled ? 'A' : keyMap[b.number] || p.correct || null;
    if (correct && !p.options.some((o) => o.key === correct)) correct = null;
    return {
      number: b.number,
      text: p.text,
      options: p.options,
      correct,
      hint: '',
      explanation: '',
      isCancelled: !!p.isCancelled,
      hasImage: !!p.hasImage,
      possibleOcrError: !!p.possibleOcrError,
      sourcePageIndex: b.pageNums?.length ? Math.max(0, b.pageNums[0] - 1) : null,
      _sourcePages: b.pageNums || [],
      _rawBlock: b.block,
    };
  });

  const hasKey = hasKeyFlag || Object.keys(keyMap).length > 0;
  const warnings = computeBookletWarnings(questions, hasKey);

  return { questions, warnings, hasKey };
}

function parseText(rawText) {
  const text = normalizeText(rawText);
  const { body, key, hasKey } = extractAnswerKey(text);
  const tagged = body.split('\n').map((ln) => ({ text: ln, hasImages: false }));
  const res = buildQuestionsFromTaggedLines(tagged, key, hasKey);
  res.questions.forEach((q) => {
    delete q._sourcePages;
    delete q._rawBlock;
  });
  return res;
}

// ---------------------------------------------------------------------------
// Self-Verification & Targeted Auto-Repair Pipeline (Pass 1 Local + Pass 2 AI)
// ---------------------------------------------------------------------------

function inspectQuestionIssues(q, { hasKey = false, expectedMinOptions = 4 } = {}) {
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
  if (opts.length < expectedMinOptions) issues.push('few_options');
  if (!q.hasImage && opts.some((o) => !String(o.text || '').trim())) issues.push('missing_option_slot');
  if (/(?:^|\s)[B-E]\)\s+\S/.test(stem) && /(?:^|\s)[C-E]\)\s+\S/.test(stem)) {
    issues.push('inline_options_in_stem');
  }
  if (hasKey && (!q.correct || !opts.some((o) => o.key === q.correct))) {
    issues.push('missing_correct');
  }
  if (
    q.possibleOcrError ||
    isGarbledText(stem) ||
    hasSuspiciousTurkishEncoding(stem) ||
    opts.some((o) => isGarbledText(o.text) || hasSuspiciousTurkishEncoding(o.text))
  ) {
    issues.push('garbled_text');
  }
  return issues;
}

function scoreQuestionQuality(q, opts) {
  const issues = inspectQuestionIssues(q, opts);
  const nonEmptyOpts = (q.options || []).filter((o) => String(o.text || '').trim()).length;
  // Lower penalty is better
  return issues.length * 10 - nonEmptyOpts * 2 - (q.text?.trim() ? 3 : 0);
}

/**
 * Pass 1 Local Targeted Re-Parse:
 * Locates a flagged question's source page(s) in rawPages, re-extracts with relaxed tolerances
 * (yTol=4.5, dynamic footer margin only, tight inline option recovery), and keeps the improved result.
 */
function repairQuestionLocally(q, rawPages, repeatingHeaders, bodyFontSize, bookletOpts) {
  let best = q;
  let bestScore = scoreQuestionQuality(q, bookletOpts);

  // Strategy A: Re-parse trapped inline options directly from rawBlock or stem
  const rawSrc = q._rawBlock || q.text || '';
  if (rawSrc && (/(?:^|\s)[A-E]\)\s*\S/.test(rawSrc) || q.options.length < bookletOpts.expectedMinOptions)) {
    const retry = parseBlock(rawSrc, !!q.hasImage, { tightInline: true });
    if (retry.options.length >= 2) {
      const cand = {
        ...q,
        text: retry.text || q.text,
        options: retry.options,
        correct: q.correct && retry.options.some((o) => o.key === q.correct) ? q.correct : retry.correct || q.correct,
        hasImage: !!retry.hasImage,
        possibleOcrError: !!retry.possibleOcrError,
      };
      const sc = scoreQuestionQuality(cand, bookletOpts);
      if (sc < bestScore) {
        best = cand;
        bestScore = sc;
      }
    }
  }

  // Strategy B: Re-extract the specific source page(s) with relaxed margin & baseline tolerances
  if (Array.isArray(rawPages) && rawPages.length && Array.isArray(q._sourcePages) && q._sourcePages.length) {
    const targetNums = new Set(q._sourcePages);
    // Also include immediately adjacent page in case a question straddled a page break
    for (const pn of q._sourcePages) targetNums.add(pn + 1);
    const subPages = rawPages.filter((pg) => targetNums.has(pg.pageNum));

    for (const yTol of [4.5, 2.2]) {
      const tagged = [];
      for (const pg of subPages) {
        const filtered = { ...pg, ...filterPageItems(pg, bodyFontSize, { relaxed: true }) };
        const rec = reconstructQuestionPage(filtered, repeatingHeaders, { yTol });
        for (const ln of rec.lines) {
          tagged.push({ text: ln, hasImages: rec.hasImages, pageNum: pg.pageNum });
        }
      }
      const blocks = splitQuestionsFromLines(tagged);
      const match = blocks.find((b) => b.number === q.number);
      if (!match) continue;
      const p = parseBlock(match.block, match.hasPageImages, { tightInline: true });
      if (p.options.length >= 2) {
        const cand = {
          ...q,
          text: p.text || q.text,
          options: p.options,
          correct: q.correct && p.options.some((o) => o.key === q.correct) ? q.correct : p.correct || q.correct,
          hasImage: !!p.hasImage,
          possibleOcrError: !!p.possibleOcrError,
        };
        const sc = scoreQuestionQuality(cand, bookletOpts);
        if (sc < bestScore) {
          best = cand;
          bestScore = sc;
        }
      }
    }
  }

  return best;
}

/**
 * Mandatory post-extraction verification & targeted repair pass across every parsed booklet/question.
 * Emits live progress `{ stage: 'verifying', current, total }` for the Ghost Card UI.
 */
async function verifyAndRepairQuestions(result, { rawPages = [], repeatingHeaders = new Set(), bodyFontSize = 10, signal, onProgress, aiRepairFn } = {}) {
  const booklets = Array.isArray(result?.booklets) ? result.booklets : [];
  const totalQs = booklets.reduce((sum, b) => sum + (b.questions?.length || 0), 0);
  let checked = 0;

  for (let bi = 0; bi < booklets.length; bi++) {
    const bk = booklets[bi];
    const qs = bk.questions || [];
    if (!qs.length) continue;

    // Infer expected option count for this booklet (4 or 5 if majority have 4+; else 2 for short quizzes)
    const count4Plus = qs.filter((q) => (q.options?.length || 0) >= 4).length;
    const expectedMinOptions = count4Plus >= Math.ceil(qs.length * 0.5) ? 4 : 2;
    const bookletOpts = { hasKey: !!bk.hasKey, expectedMinOptions };

    // Pass 1: Verify every question and apply fast local re-parse to any flagged items
    const stillBroken = [];
    for (let qi = 0; qi < qs.length; qi++) {
      if (signal?.aborted) throw new Error('Cancelled');
      checked++;
      if (typeof onProgress === 'function' && (checked === 1 || checked === totalQs || checked % 3 === 0)) {
        onProgress({ stage: 'verifying', current: checked, total: totalQs });
      }
      if (qi > 0 && qi % 20 === 0) await new Promise((r) => setImmediate(r));

      let q = qs[qi];
      let issues = inspectQuestionIssues(q, bookletOpts);
      if (issues.length > 0) {
        q = repairQuestionLocally(q, rawPages, repeatingHeaders, bodyFontSize, bookletOpts);
        qs[qi] = q;
        issues = inspectQuestionIssues(q, bookletOpts);
      }

      const critical = issues.filter((code) => code !== 'missing_correct');
      if (critical.length > 0) {
        stillBroken.push({ index: qi, question: q, issues });
      }
    }

    // Pass 2: Targeted Smart AI Repair ONLY for broken questions (fast + high accuracy)
    if (stillBroken.length > 0 && typeof aiRepairFn === 'function' && !signal?.aborted) {
      try {
        const repairedMap = await aiRepairFn({
          booklet: bk,
          broken: stillBroken,
          rawPages,
          signal,
        });
        if (repairedMap && typeof repairedMap === 'object') {
          for (const entry of stillBroken) {
            const fixed = repairedMap[entry.question.number];
            if (!fixed || !fixed.text || !Array.isArray(fixed.options) || fixed.options.length < 2) continue;
            const orig = qs[entry.index];
            const merged = {
              ...orig,
              text: formatQuestionStem(fixed.text),
              options: fixed.options.map((o, i) => ({
                key: LETTERS[i] || o.key,
                text: String(o.text || '').trim(),
                explanation: orig.options[i]?.explanation || '',
              })),
              correct: orig.correct || fixed.correct || null,
              hasImage: !!fixed.hasImage || orig.hasImage,
              possibleOcrError: false,
            };
            if (scoreQuestionQuality(merged, bookletOpts) <= scoreQuestionQuality(orig, bookletOpts)) {
              qs[entry.index] = merged;
            }
          }
        }
      } catch (err) {
        console.warn('[parser] Pass 2 targeted AI repair skipped:', err.message || err);
      }
    }

    // Final cleanup: strip internal repair metadata and refresh booklet warnings
    for (const q of qs) {
      q.text = formatQuestionStem(q.text);
      const finalIssues = inspectQuestionIssues(q, bookletOpts);
      q.possibleOcrError = finalIssues.includes('garbled_text');
      delete q._sourcePages;
      delete q._rawBlock;
    }
    bk.warnings = computeBookletWarnings(qs, bk.hasKey);
  }

  if (booklets.length) {
    result.questions = booklets[0].questions;
    result.warnings = booklets[0].warnings;
    result.hasKey = booklets[0].hasKey;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Full Coordinate-Aware Multi-Booklet Pipeline
// ---------------------------------------------------------------------------

function firstQuestionNumberOnLines(lines) {
  for (const ln of lines) {
    const m = ln.match(Q_START_RE);
    if (m) return parseInt(m[1], 10);
  }
  return null;
}

function maxQuestionNumberOnLines(lines) {
  let max = 0;
  for (const ln of lines) {
    const m = ln.match(Q_START_RE);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n <= 250 && n > max) max = n;
    }
  }
  return max;
}

function parseStructuredPages(rawPages, fallbackTitle = 'Test', { keepMeta = false } = {}) {
  const bodyFontSize = computeBodyFontSize(rawPages);

  const filteredPages = rawPages.map((pg) => {
    const f = filterPageItems(pg, bodyFontSize);
    return { ...pg, ...f };
  });

  const repeatingHeaders = findRepeatingHeaderFooterTexts(filteredPages);
  const detectedTitle = filteredPages.find((p) => p.titleCandidate)?.titleCandidate || '';

  const groups = [];
  const trailingKeys = [];
  let current = null;

  const ensureGroup = (code) => {
    if (!current) {
      current = { code: code || null, taggedLines: [], key: {}, hasKey: false, highestQ: 0 };
      groups.push(current);
    } else if (code && !current.code) {
      current.code = code;
    }
  };

  for (const pg of filteredPages) {
    const ak = analyzeAnswerKeyPage(pg.bodyItems);
    if (ak.isAnswerKeyPage) {
      const keyCode = ak.bookletCode || pg.bookletHint || null;
      if (current && current.taggedLines.length && !current.hasKey && (!keyCode || !current.code || current.code === keyCode)) {
        Object.assign(current.key, ak.key);
        current.hasKey = true;
        if (keyCode && !current.code) current.code = keyCode;
        current = null;
      } else {
        trailingKeys.push({ code: keyCode, key: ak.key });
      }
      continue;
    }

    const qPage = reconstructQuestionPage(pg, repeatingHeaders);
    const firstQ = firstQuestionNumberOnLines(qPage.lines);
    const maxQ = maxQuestionNumberOnLines(qPage.lines);
    const pageCode = pg.bookletHint || null;

    const isReset =
      current &&
      current.highestQ >= 3 &&
      firstQ === 1 &&
      (!pageCode || !current.code || pageCode !== current.code || current.highestQ >= 5);

    if (isReset) current = null;

    ensureGroup(pageCode);

    for (const ln of qPage.lines) {
      current.taggedLines.push({ text: ln, hasImages: qPage.hasImages, pageNum: pg.pageNum });
    }
    if (maxQ > current.highestQ) current.highestQ = maxQ;

    if (qPage.inlineKeyFound) {
      Object.assign(current.key, qPage.inlineKey);
      current.hasKey = true;
      current = null;
    }
  }

  for (const tk of trailingKeys) {
    let target =
      (tk.code && groups.find((g) => g.code === tk.code && !g.hasKey)) ||
      groups.find((g) => !g.hasKey);
    if (target) {
      Object.assign(target.key, tk.key);
      target.hasKey = true;
      if (tk.code && !target.code) target.code = tk.code;
    }
  }

  const allSampleText = groups
    .flatMap((g) => g.taggedLines.slice(0, 15).map((l) => l.text))
    .join(' ');
  const isTr = looksTurkish(allSampleText + ' ' + detectedTitle);

  const booklets = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    let keyMap = g.key;
    let hasKey = g.hasKey;
    let linesToParse = g.taggedLines;

    if (!hasKey) {
      const joined = g.taggedLines.map((l) => l.text).join('\n');
      const ext = extractAnswerKey(joined);
      if (ext.hasKey) {
        keyMap = ext.key;
        hasKey = true;
        const bodyCount = ext.body.split('\n').length;
        linesToParse = g.taggedLines.slice(0, bodyCount);
      }
    }

    const parsed = buildQuestionsFromTaggedLines(linesToParse, keyMap, hasKey);
    if (!keepMeta) {
      parsed.questions.forEach((q) => {
        delete q._sourcePages;
        delete q._rawBlock;
      });
    }
    if (parsed.questions.length || groups.length === 1) {
      booklets.push({
        label: formatBookletLabel(g.code, i, isTr),
        code: g.code || null,
        questions: parsed.questions,
        warnings: parsed.warnings,
        hasKey: parsed.hasKey,
      });
    }
  }

  if (!booklets.length) {
    booklets.push({
      label: isTr ? 'Bölüm 1' : 'Group 1',
      code: null,
      questions: [],
      warnings: ['no_questions'],
      hasKey: false,
    });
  }

  const first = booklets[0];
  return {
    title: fallbackTitle || detectedTitle || 'Test',
    detectedTitle,
    booklets,
    questions: first.questions,
    warnings: first.warnings,
    hasKey: first.hasKey,
    ...(keepMeta ? { _repeatingHeaders: repeatingHeaders, _bodyFontSize: bodyFontSize } : {}),
  };
}

/** Main entry point for local offline PDF parsing from a Buffer (powered by MuPDF WASM). */
async function parsePdfDocument(buffer, fileName = 'Test', opts = {}) {
  const rawPages = await extractPdfPages(buffer, opts);
  const totalChars = rawPages.reduce(
    (sum, pg) => sum + pg.rawItems.reduce((s, it) => s + it.str.trim().length, 0),
    0
  );
  if (totalChars < 20) {
    return { empty: true, pages: rawPages };
  }
  const fallbackTitle = String(fileName || 'Test').replace(/\.pdf$/i, '');
  const result = parseStructuredPages(rawPages, fallbackTitle, { keepMeta: true });
  const repeatingHeaders = result._repeatingHeaders || new Set();
  const bodyFontSize = result._bodyFontSize || 10;
  delete result._repeatingHeaders;
  delete result._bodyFontSize;

  await verifyAndRepairQuestions(result, {
    rawPages,
    repeatingHeaders,
    bodyFontSize,
    signal: opts.signal,
    onProgress: opts.onProgress,
    aiRepairFn: opts.aiRepairFn,
  });

  return { empty: false, ...result };
}

/** Reconstructs clean reading-order text across pages (powered by MuPDF WASM). */
async function parsePdfBuffer(buffer, opts = {}) {
  const rawPages = await extractPdfPages(buffer, opts);
  const bodyFontSize = computeBodyFontSize(rawPages);
  const filteredPages = rawPages.map((pg) => ({ ...pg, ...filterPageItems(pg, bodyFontSize) }));
  const repeating = findRepeatingHeaderFooterTexts(filteredPages);
  return filteredPages
    .map((pg) => {
      const ak = analyzeAnswerKeyPage(pg.bodyItems);
      if (ak.isAnswerKeyPage) {
        return buildLines(pg.bodyItems, 3)
          .map((l) => l.text)
          .join('\n');
      }
      return reconstructQuestionPage(pg, repeating).lines.join('\n');
    })
    .join('\n');
}

/**
 * Renders a single PDF page to a crisp PNG data URL using MuPDF (offline, fast).
 * Used for Source PDF Page Preview & Interactive Region Crop.
 */
async function renderPdfPagePng(buffer, pageIndex = 0, { scale = 2.0 } = {}) {
  const mupdf = await loadMupdf();
  const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
  try {
    const pageCount = doc.countPages();
    if (pageCount <= 0) throw new Error('PDF has 0 pages');
    const safeIdx = Math.max(0, Math.min(pageCount - 1, Number(pageIndex) || 0));
    const page = doc.loadPage(safeIdx);
    let pixmap = null;
    try {
      const clampedScale = Math.max(0.75, Math.min(3.5, Number(scale) || 2.0));
      pixmap = page.toPixmap(mupdf.Matrix.scale(clampedScale, clampedScale), mupdf.ColorSpace.DeviceRGB, false, true);
      const pngBytes = pixmap.asPNG();
      return {
        ok: true,
        pageIndex: safeIdx,
        pageCount,
        width: pixmap.getWidth(),
        height: pixmap.getHeight(),
        dataUrl: `data:image/png;base64,${Buffer.from(pngBytes).toString('base64')}`,
      };
    } finally {
      if (pixmap && typeof pixmap.destroy === 'function') pixmap.destroy();
      if (page && typeof page.destroy === 'function') page.destroy();
    }
  } finally {
    if (doc && typeof doc.destroy === 'function') doc.destroy();
  }
}

/**
 * Targeted Re-Scan & Repair:
 * Re-parses ONLY the requested question numbers from a source PDF (with Pass 1 local relaxed
 * re-extraction + optional Pass 2 targeted Smart AI page-crop repair), returning clean before/after candidates.
 */
async function rescanSpecificQuestions(
  buffer,
  { questionNumbers = [], bookletIndex = 0, bookletLabel = '', aiRepairFn = null, signal, onProgress } = {}
) {
  const wantedSet = new Set((questionNumbers || []).map((n) => Number(n)).filter((n) => n >= 1));
  if (!wantedSet.size) return { ok: true, repaired: {}, bookletIndex, bookletLabel };

  const rawPages = await extractPdfPages(buffer, { signal, onProgress });
  const parsed = parseStructuredPages(rawPages, 'Rescan', { keepMeta: true });
  const repeatingHeaders = parsed._repeatingHeaders || new Set();
  const bodyFontSize = parsed._bodyFontSize || 10;
  delete parsed._repeatingHeaders;
  delete parsed._bodyFontSize;

  const booklets = parsed.booklets || [];
  let bkIdx = Math.max(0, Math.min(booklets.length - 1, Number(bookletIndex) || 0));
  if (bookletLabel) {
    const byLbl = booklets.findIndex((b) => String(b.label || '').toLowerCase() === String(bookletLabel).toLowerCase());
    if (byLbl >= 0) bkIdx = byLbl;
  }
  const bk = booklets[bkIdx] || booklets[0];
  if (!bk) return { ok: true, repaired: {}, bookletIndex: 0, bookletLabel: '' };

  const count4Plus = bk.questions.filter((q) => (q.options?.length || 0) >= 4).length;
  const expectedMinOptions = count4Plus >= Math.ceil(bk.questions.length * 0.5) ? 4 : 2;
  const bookletOpts = { hasKey: !!bk.hasKey, expectedMinOptions };

  const repaired = {};
  const stillBroken = [];
  const totalWanted = wantedSet.size;
  let checked = 0;

  for (const origQ of bk.questions) {
    if (!wantedSet.has(origQ.number)) continue;
    if (signal?.aborted) throw new Error('Cancelled');
    checked++;
    onProgress?.({ stage: 'verifying', current: checked, total: totalWanted });

    // Run aggressive Pass 1 local repair on every requested question
    let best = repairQuestionLocally(origQ, rawPages, repeatingHeaders, bodyFontSize, bookletOpts);
    const issues = inspectQuestionIssues(best, bookletOpts);
    repaired[origQ.number] = best;

    if (issues.filter((c) => c !== 'missing_correct').length > 0) {
      stillBroken.push({ index: origQ.number, question: best, issues });
    }
  }

  // Pass 2: Targeted Smart AI repair ONLY on selected questions that still fail validation (if AI enabled)
  if (stillBroken.length > 0 && typeof aiRepairFn === 'function' && !signal?.aborted) {
    try {
      const aiMap = await aiRepairFn({ booklet: bk, broken: stillBroken, rawPages, signal });
      if (aiMap && typeof aiMap === 'object') {
        for (const entry of stillBroken) {
          const fixed = aiMap[entry.question.number];
          if (!fixed || !fixed.text || !Array.isArray(fixed.options) || (!fixed.isCancelled && fixed.options.length < 2)) {
            continue;
          }
          const base = repaired[entry.question.number] || entry.question;
          repaired[entry.question.number] = {
            ...base,
            text: formatQuestionStem(fixed.text),
            options: fixed.options.map((o, i) => ({
              key: LETTERS[i] || o.key,
              text: String(o.text || '').trim(),
              explanation: '',
            })),
            correct: base.correct || fixed.correct || null,
            isCancelled: !!fixed.isCancelled,
            hasImage: !!fixed.hasImage || base.hasImage,
            possibleOcrError: false,
          };
        }
      }
    } catch (err) {
      console.warn('[rescan] Pass 2 targeted AI repair skipped:', err.message || err);
    }
  }

  // Clean internal metadata before returning
  for (const num of Object.keys(repaired)) {
    const q = repaired[num];
    q.text = formatQuestionStem(q.text);
    q.possibleOcrError = inspectQuestionIssues(q, bookletOpts).includes('garbled_text');
    delete q._sourcePages;
    delete q._rawBlock;
  }

  return {
    ok: true,
    repaired,
    bookletIndex: bkIdx,
    bookletLabel: bk.label || '',
  };
}

module.exports = {
  parsePdfDocument,
  parseStructuredPages,
  extractPdfPages,
  extractPageUnderlineSegments,
  parsePdfBuffer,
  parseText,
  extractAnswerKey,
  normalizeText,
  repairTurkishGlyphs,
  hasSuspiciousTurkishEncoding,
  stripInlineMarkup,
  parseHorizontalAnswerTable,
  splitTwoColumns,
  buildLines,
  formatQuestionStem,
  isGarbledText,
  detectPageFooterTopY,
  inspectQuestionIssues,
  verifyAndRepairQuestions,
  renderPdfPagePng,
  rescanSpecificQuestions,
  CANCELLED_Q_RE,
  loadMupdf,
};

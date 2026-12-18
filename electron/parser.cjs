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

const ITEM_START_RE = /^(?:(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\s*[.)-]\s+|\d{1,2}\s*[.)-]\s+|[•●▪▸\-–—]\s+)/;

const PROMPT_TRANSITION_RE =
  /^(?:Yukar[ıi]daki(?:lerden)?|Yukar[ıi]da\s+verilen|Buna\s+g[öo]re|Bu\s+(?:bilgilere|a[çc][ıi]klamaya|par[çc]aya|metne|verilere|duruma)\s+g[öo]re|A[şs]a[ğg][ıi]dakilerden\s+hangisi)/i;

// Common technical / exam acronyms that legitimately have no vowels and >= 5 chars
const KNOWN_ACRONYMS = new Set([
  'HTTPS', 'HTML5', 'XHTML', 'DHTML', 'MSSQL', 'MYSQL', 'NOSQL', 'RDBMS', 'SCORM',
  'SFTP', 'SMTP', 'DHCP', 'CRUD', 'MVVM', 'GDPR', 'KVKK', 'TBMM', 'OSYM', 'KPSS',
  'WSDL', 'XSLT', 'XPATH', 'VLAN', 'WLAN', 'CSRF', 'DDOS', 'MITM', 'NTLM', 'LDAP',
  'SAML', 'CMYK', 'WCAG', 'NVME', 'HDMI', 'VRAM', 'PBKDF', 'BCRYPT', 'SCRYPT',
  'XMLHTTP', 'TCP/IP', 'HTTPS/SSL',
]);

// ---------------------------------------------------------------------------
// Text normalization, itemized stem formatting & garbled-option detector
// ---------------------------------------------------------------------------

function normalizeItemStr(raw) {
  return String(raw || '')
    .normalize('NFC')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u0000\u200b\ufeff]/g, '');
}

function normalizeText(text) {
  return String(text || '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u0000\u200b\ufeff]/g, '')
    .split('\n')
    .filter((ln) => !isBoilerplateLine(ln))
    .join('\n');
}

function isBoilerplateLine(ln) {
  const s = ln.trim();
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
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // 1. If the stem contains "I. ..." (Roman itemized statements), split any inline II. / III. / IV. / V. / VI. onto new lines
  if (/(?:^|\n|\s)I\.\s+\S/.test(s)) {
    s = s.replace(/([^\n])\s+(II|III|IV|V|VI)\.\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü0-9"“'‘])/g, '$1\n$2. ');
    s = s.replace(/([.:])\s+(I\.\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü]))/g, '$1\n$2');
  }

  // 2. On the last Roman-numeral item line, separate any trailing question sentence onto its own paragraph
  // e.g. "IV. Varsayılan kurulumla gelir. Drupal İçerik Yapılandırma Aracı ile ilgili yukarıda verilenlerden hangileri doğrudur?"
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

  // 3. Ensure capitalized sentence-initial Turkish prompt transitions start a clean paragraph (\n\n)
  const capTransition =
    '(?:Yukar[ıi]dakilerden|Yukar[ıi]da\\s+verilen(?:lere)?|Yukar[ıi]daki\\s+(?:c[üu]mlede|ifadeler|bilgiler|[öo]nc[üu]ller|maddeler|a[çc][ıi]klama|metinde|par[çc]ada)|Buna\\s+g[öo]re,|Bu\\s+(?:bilgilere|a[çc][ıi]klamaya|par[çc]aya|metne|verilere)\\s+g[öo]re)';
  s = s.replace(new RegExp(`([.?!:])\\s+(${capTransition})`, 'g'), '$1\n\n$2');
  s = s.replace(new RegExp(`([^\\n])\\n(${capTransition})`, 'g'), '$1\n\n$2');

  return s.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Garbled CID-shifted option sanity detector.
 * Catches strings like "TJRUQFYJX" (Templates), "KF^SFP PTI" (Kaynak kod), "X^XYJR", etc.
 * while ignoring real acronyms (HTTPS, HTML, CSS, CMS, SQL, PHP, İYS, etc.) and Roman numerals.
 */
function isGarbledText(text) {
  const s = String(text || '').trim();
  if (!s) return false;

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
 * Extracts coordinate-aware text spans & image flags for every page using MuPDF WASM.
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

        st = page.toStructuredText('preserve-whitespace,preserve-images');
        const rawItems = [];
        let hasImages = false;

        let lineRotated = false;
        let span = null;

        const flushSpan = () => {
          if (!span) return;
          const str = normalizeItemStr(span.chars.join(''));
          if (str.trim()) {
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
            const pdfY = pageHeight - (origin[1] - y0);
            const fontName = font?.getName?.() || '';
            const isBold = Boolean(font?.isBold?.() || /bold|black|heavy|demi/i.test(fontName));

            if (!span) {
              span = {
                chars: [c],
                minX: left,
                maxX: Math.max(right, left + fontSize * 0.25),
                ySum: pdfY,
                count: 1,
                fontSize,
                boldCount: isBold ? 1 : 0,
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
                chars: [c],
                minX: left,
                maxX: Math.max(right, left + fontSize * 0.25),
                ySum: pdfY,
                count: 1,
                fontSize,
                boldCount: isBold ? 1 : 0,
                rotated: lineRotated,
                lastChar: c,
              };
              return;
            }

            // Insert space if there is a visible inter-word gap and neither side is already whitespace
            if (gap > Math.max(1.2, fontSize * 0.16) && !/\s/.test(span.lastChar) && !/\s/.test(c)) {
              span.chars.push(' ');
            }
            span.chars.push(c);
            span.minX = Math.min(span.minX, left);
            span.maxX = Math.max(span.maxX, right);
            span.ySum += pdfY;
            span.count++;
            if (isBold) span.boldCount++;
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
      text: text.replace(/[ \t]{2,}/g, ' ').trim(),
      items: ln.items,
    };
  });
}

function filterPageItems(page, bodyFontSize) {
  const maxBodyFont = Math.max(16, bodyFontSize * 1.55);
  const topCutoff = page.pageHeight - 55;
  const bottomCutoff = 60;

  let bookletHint = null;
  let titleCandidate = '';
  const bodyItems = [];

  for (const it of page.rawItems) {
    if (it.rotated) continue;

    const hint = detectBookletCode(it.str);
    if (hint && !bookletHint) bookletHint = hint;

    if (it.y > topCutoff || it.y < bottomCutoff) continue;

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

  return { bodyItems, bookletHint, titleCandidate };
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
 * or when transitioning from non-bold items into a bold question prompt line.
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
      const boldTransition = !prev.isBold && cur.isBold && !ITEM_START_RE.test(cur.text);
      if (dy > gapThresh || boldTransition) {
        out.push('');
      }
    }
    out.push(cur.text);
  }
  return out;
}

function reconstructQuestionPage(page, repeatingHeaders) {
  const cleanLineList = (lines) =>
    lines
      .filter((ln) => ln.text && !isBoilerplateLine(ln.text) && !repeatingHeaders.has(ln.text))
      .filter((ln) => !/^\s*[A-D]\s*$/.test(ln.text));

  const fullLines = buildLines(page.bodyItems, 3);
  const inlineKeyLine = fullLines.find((ln) => KEY_LINE_RE.test(ln.text));
  let questionItems = page.bodyItems;
  let inlineKey = {};
  let inlineKeyFound = false;

  if (inlineKeyLine) {
    const above = page.bodyItems.filter((it) => it.y > inlineKeyLine.y + 4);
    const below = page.bodyItems.filter((it) => it.y <= inlineKeyLine.y + 4);
    const horiz = parseHorizontalAnswerTable(below);
    const pairMap = parsePairs(
      buildLines(below, 3)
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
  let orderedLines;
  if (col.isTwoCol) {
    const leftLines = linesWithParagraphBreaks(cleanLineList(buildLines(col.leftItems, 3)));
    const rightLines = linesWithParagraphBreaks(cleanLineList(buildLines(col.rightItems, 3)));
    orderedLines = [...leftLines, '', ...rightLines];
  } else {
    orderedLines = linesWithParagraphBreaks(cleanLineList(buildLines(questionItems, 3)));
  }

  return {
    lines: orderedLines,
    isTwoCol: col.isTwoCol,
    inlineKey,
    inlineKeyFound,
    hasImages: page.hasImages,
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
    return { number: c.num, block, hasPageImages };
  });
}

const OPT_LINE_RE = /^(\s*(?:\(([A-Ea-e])\)|([A-Ea-e])\)|([A-Ea-e])\.(?=\s|$))\s*)(.*)$/;
const OPT_INLINE_RE = /(^|\s)(?:\(([A-Ea-e])\)|([A-Ea-e])[.)])\s+(?=\S)/gm;

function findBestOptionChain(markers) {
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
  return best;
}

/**
 * Cleans stem text while preserving real line breaks for itemized lists (I., II., III., IV.,
 * numbered sub-items, bullets) and real paragraph gaps (empty lines / bold prompt transitions).
 */
function cleanStemPreservingStructure(rawStem) {
  const lines = String(rawStem || '').split('\n');
  const out = [];
  let curPara = '';

  const flush = () => {
    if (curPara.trim()) out.push(curPara.replace(/[ \t]{2,}/g, ' ').trim());
    curPara = '';
  };

  for (const raw of lines) {
    const ln = raw.replace(/[ \t]+/g, ' ').trim();
    if (!ln) {
      flush();
      if (out.length && out[out.length - 1] !== '') out.push('');
      continue;
    }
    if (ITEM_START_RE.test(ln)) {
      flush();
      curPara = ln;
      continue;
    }
    if (PROMPT_TRANSITION_RE.test(ln)) {
      flush();
      if (out.length && out[out.length - 1] !== '') out.push('');
      curPara = ln;
      continue;
    }
    curPara = curPara ? `${curPara} ${ln}` : ln;
  }
  flush();

  while (out.length && out[0] === '') out.shift();
  while (out.length && out[out.length - 1] === '') out.pop();

  return formatQuestionStem(out.join('\n'));
}

function parseBlock(raw, hasPageImages = false) {
  let text = String(raw || '').replace(/[ \t]+/g, ' ');
  let correct = null;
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

  let best = findBestOptionChain(lineMarkers);

  // Pass 2: Inline options on the same line
  if (best.length < 2) {
    const inlineMarkers = [];
    const re = new RegExp(OPT_INLINE_RE.source, 'gm');
    let m;
    while ((m = re.exec(text))) {
      const letter = (m[2] || m[3]).toUpperCase();
      inlineMarkers.push({ letter, start: m.index + m[1].length, end: re.lastIndex });
    }
    const inlineBest = findBestOptionChain(inlineMarkers);
    if (inlineBest.length >= 2) best = inlineBest;
  }

  if (best.length < 2) {
    const stem = cleanStemPreservingStructure(text);
    const hasImage = hasPageImages && IMAGE_CUE_RE.test(stem);
    const possibleOcrError = isGarbledText(stem);
    return { text: stem, options: [], correct, hasImage, possibleOcrError };
  }

  const stem = cleanStemPreservingStructure(text.slice(0, best[0].start));
  const options = best.map((mk, k) => ({
    key: mk.letter,
    text: cleanInline(text.slice(mk.end, k + 1 < best.length ? best[k + 1].start : text.length)),
    explanation: '',
  }));

  const hasEmptyOption = options.some((o) => !o.text);
  const hasImage = hasEmptyOption || (hasPageImages && IMAGE_CUE_RE.test(stem));
  const possibleOcrError = isGarbledText(stem) || options.some((o) => isGarbledText(o.text));

  return { text: stem, options, correct, hasImage, possibleOcrError };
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

function buildQuestionsFromTaggedLines(taggedLines, keyMap, hasKeyFlag) {
  const blocks = splitQuestionsFromLines(taggedLines);
  const questions = blocks.map((b) => {
    const p = parseBlock(b.block, b.hasPageImages);
    let correct = keyMap[b.number] || p.correct || null;
    if (correct && !p.options.some((o) => o.key === correct)) correct = null;
    return {
      number: b.number,
      text: p.text,
      options: p.options,
      correct,
      hint: '',
      explanation: '',
      hasImage: !!p.hasImage,
      possibleOcrError: !!p.possibleOcrError,
    };
  });

  const warnings = [];
  const noOpts = questions.filter((q) => q.options.length < 2).length;
  const noKey = questions.filter((q) => !q.correct).length;
  const imgCount = questions.filter((q) => q.hasImage).length;
  const ocrCount = questions.filter((q) => q.possibleOcrError).length;
  if (!questions.length) warnings.push('no_questions');
  if (noOpts) warnings.push({ code: 'no_options', n: noOpts });
  if (questions.length && !hasKeyFlag && noKey) warnings.push({ code: 'no_key', n: noKey });
  else if (noKey) warnings.push({ code: 'missing_correct', n: noKey });
  if (imgCount) warnings.push({ code: 'has_images', n: imgCount });
  if (ocrCount) warnings.push({ code: 'ocr_error', n: ocrCount });

  return { questions, warnings, hasKey: hasKeyFlag || Object.keys(keyMap).length > 0 };
}

function parseText(rawText) {
  const text = normalizeText(rawText);
  const { body, key, hasKey } = extractAnswerKey(text);
  const tagged = body.split('\n').map((ln) => ({ text: ln, hasImages: false }));
  return buildQuestionsFromTaggedLines(tagged, key, hasKey);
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

function parseStructuredPages(rawPages, fallbackTitle = 'Test') {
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
      current.taggedLines.push({ text: ln, hasImages: qPage.hasImages });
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
  const result = parseStructuredPages(rawPages, fallbackTitle);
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

module.exports = {
  parsePdfDocument,
  parseStructuredPages,
  extractPdfPages,
  parsePdfBuffer,
  parseText,
  extractAnswerKey,
  normalizeText,
  parseHorizontalAnswerTable,
  splitTwoColumns,
  buildLines,
  formatQuestionStem,
  isGarbledText,
  loadMupdf,
};

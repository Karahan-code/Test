'use strict';
/**
 * Coordinate-aware offline PDF -> Quiz parser built on pdfjs-dist.
 *
 * Features:
 *  - Proper CMap + standard font data configuration for Turkish subset fonts.
 *  - Watermark removal (rotated transforms + abnormally large font sizes).
 *  - Top/bottom margin, copyright boilerplate, and repeating header/footer filtering.
 *  - Automatic two-column gutter detection & independent column reading order.
 *  - Horizontal two-row answer key tables (x-aligned) + classic key formats.
 *  - Multi-booklet (A Grubu / B Grubu) detection & splitting.
 *  - Image-based question detection (empty option texts / image cues on image pages).
 */

const fs = require('node:fs');
const path = require('node:path');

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

// ---------------------------------------------------------------------------
// Text normalization helpers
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

// ---------------------------------------------------------------------------
// pdfjs-dist loader with CMap + StandardFontData paths (works in dev & asar)
// ---------------------------------------------------------------------------

function resolvePdfjsAssetDir(sub) {
  const pkgDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const unpacked = pkgDir.replace(/([\\/])app\.asar([\\/])/i, '$1app.asar.unpacked$2');
  const base = fs.existsSync(path.join(unpacked, sub)) ? unpacked : pkgDir;
  return path.join(base, sub) + path.sep;
}

let pdfjsPromise = null;
async function loadPdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

/**
 * Extracts coordinate-aware items for every page in a PDF buffer.
 * Each item: { str, x, y, width, height, fontSize, a, b, c, d, rotated }
 */
async function extractPdfPages(buffer) {
  const pdfjs = await loadPdfjs();
  const cMapUrl = resolvePdfjsAssetDir('cmaps');
  const standardFontDataUrl = resolvePdfjsAssetDir('standard_fonts');

  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    cMapUrl,
    cMapPacked: true,
    standardFontDataUrl,
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;

  const OPS = pdfjs.OPS || {};
  const imageOps = new Set(
    [
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageXObjectRepeat,
      OPS.paintJpegXObject,
    ].filter((v) => v !== undefined)
  );

  const pages = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const offsetX = page.view?.[0] || 0;
      const offsetY = page.view?.[1] || 0;
      const pageWidth = viewport.width;
      const pageHeight = viewport.height;

      const content = await page.getTextContent({ includeMarkedContent: false });
      const rawItems = [];
      for (const it of content.items) {
        if (typeof it.str !== 'string') continue;
        const str = normalizeItemStr(it.str);
        if (!str.trim()) continue;
        const [a, b, c, d, tx, ty] = it.transform || [10, 0, 0, 10, 0, 0];
        const rotated = Math.abs(b) > 0.1 || Math.abs(c) > 0.1;
        const fontSize = Math.hypot(c, d) || Math.hypot(a, b) || Math.abs(it.height) || 10;
        rawItems.push({
          str,
          x: tx - offsetX,
          y: ty - offsetY,
          width: Math.abs(it.width || 0),
          height: Math.abs(it.height || fontSize),
          fontSize,
          a,
          b,
          c,
          d,
          rotated,
        });
      }

      let hasImages = false;
      try {
        const opList = await page.getOperatorList();
        if (opList?.fnArray) {
          for (let k = 0; k < opList.fnArray.length; k++) {
            if (imageOps.has(opList.fnArray[k])) {
              hasImages = true;
              break;
            }
          }
        }
      } catch {
        // non-fatal
      }

      pages.push({ pageNum: p, pageWidth, pageHeight, rawItems, hasImages });
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return pages;
}

// ---------------------------------------------------------------------------
// Filtering watermarks, margins, headers & footers
// ---------------------------------------------------------------------------

/**
 * Computes document-wide median body font size across non-rotated, non-margin items.
 */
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
 * Preserves actual word spacing using x gaps.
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
    for (const it of ln.items) {
      minX = Math.min(minX, it.x);
      maxX = Math.max(maxX, it.x + it.width);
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
      text: text.replace(/[ \t]{2,}/g, ' ').trim(),
      items: ln.items,
    };
  });
}

/**
 * Filters rotated watermarks, abnormally large watermark/stamp fonts, and top/bottom margins.
 * Also inspects removed header items to harvest booklet hints ("A Grubu", "... - B") and course title.
 */
function filterPageItems(page, bodyFontSize) {
  const maxBodyFont = Math.max(16, bodyFontSize * 1.55);
  const topCutoff = page.pageHeight - 55;
  const bottomCutoff = 60;

  let bookletHint = null;
  let titleCandidate = '';
  const bodyItems = [];

  for (const it of page.rawItems) {
    // 1. Discard rotated items (diagonal watermarks)
    if (it.rotated) continue;

    // 2. Peek booklet hints before discarding top/bottom margins or huge booklet letters
    const hint = detectBookletCode(it.str);
    if (hint && !bookletHint) bookletHint = hint;

    // 3. Discard top and bottom margins
    if (it.y > topCutoff || it.y < bottomCutoff) continue;

    // 4. Discard abnormally large fonts (watermarks, giant "A" / "B" booklet stamps)
    if (it.fontSize > maxBodyFont) {
      if (!bookletHint && /^[A-D]$/.test(it.str.trim()) && it.x > page.pageWidth * 0.7 && it.y > page.pageHeight * 0.75) {
        bookletHint = it.str.trim();
      }
      continue;
    }

    bodyItems.push(it);
  }

  // Peek lines in the top band for booklet hint / title candidate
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

/**
 * Finds text lines that repeat verbatim near the top (> 80% height) or bottom (< 15% height)
 * across 2+ pages (e.g. "2022 GÜZ DÖNEM SONU - A", course name headers).
 */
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

/**
 * Splits a line's items into individual whitespace-separated tokens with estimated x-center coordinates.
 * Works whether each table cell is a separate PDF text item OR multiple cells share one spaced item.
 */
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

/**
 * Detects horizontal two-row answer key tables:
 *   Row N:   1  2  3  4  5  ... 20
 *   Row N+1: A  B  A  D  C  ...  B
 * Matches each answer letter to the nearest question number column by x-center coordinate.
 */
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

    // Must look like a sequential horizontal number header row (>= 3 numbers, mostly increasing)
    if (nums.length < 3 || nums.length < numTokens.length * 0.6) continue;
    let increasing = 0;
    for (let k = 1; k < nums.length; k++) {
      if (nums[k].n > nums[k - 1].n && nums[k].n - nums[k - 1].n <= 3) increasing++;
    }
    if (increasing < Math.max(2, Math.floor((nums.length - 1) * 0.7))) continue;

    // Look at the next 1..2 rows beneath it within 48pt vertically for matching A-E letters
    let matchedRowIdx = -1;
    for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
      const yDist = lines[i].y - lines[j].y;
      if (yDist < 4 || yDist > 48) continue;
      const ansTokens = lineToPositionedTokens(lines[j]);
      const letters = ansTokens
        .filter((tk) => /^[A-Ea-e]$/.test(tk.text))
        .map((tk) => ({ letter: tk.text.toUpperCase(), cx: tk.cx }));
      if (letters.length < 3 || letters.length < ansTokens.length * 0.6) continue;

      // Estimate column pitch from adjacent numbers so distant noise never misaligns
      const gaps = [];
      for (let k = 1; k < nums.length; k++) {
        const g = nums[k].cx - nums[k - 1].cx;
        if (g > 4) gaps.push(g);
      }
      const colPitch = gaps.length ? median(gaps) : 24;
      const maxXDist = Math.max(14, colPitch * 0.65);

      // Greedy closest-pair 1-to-1 matching by |letter.cx - num.cx|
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

/**
 * Checks if a page is predominantly an Answer Key page (e.g., AÖF page 4 / page 8).
 */
function analyzeAnswerKeyPage(bodyItems) {
  const lines = buildLines(bodyItems, 3.5);
  const keyHeaderLine = lines.find((ln) => KEY_HEADER_RE.test(ln.text));
  const horiz = parseHorizontalAnswerTable(bodyItems);

  // If the page has a horizontal answer table AND does NOT contain multiple-choice question options A) B) C)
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
// Two-Column Detection & Column-First Reading Order
// ---------------------------------------------------------------------------

/**
 * Analyzes x distribution of body text items to detect a two-column layout near the midpoint.
 * Returns { isTwoCol, splitX, leftItems, rightItems, fullWidthHeaderItems }.
 */
function splitTwoColumns(items, pageWidth) {
  if (items.length < 10) {
    return { isTwoCol: false, splitX: null, leftItems: items, rightItems: [], fullWidthHeaderItems: [] };
  }

  const lo = pageWidth * 0.43;
  const hi = pageWidth * 0.57;
  const step = Math.max(1, pageWidth / 300);

  // Ignore wide items (> 48% pageWidth) when searching for the gutter so a centered title never masks it
  const colItems = items.filter((it) => it.width < pageWidth * 0.48);
  if (colItems.length < 10) {
    return { isTwoCol: false, splitX: null, leftItems: items, rightItems: [], fullWidthHeaderItems: [] };
  }

  // Evaluate crossing count at each x across [0.43*W, 0.57*W]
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

  // Require a very clean gutter (almost zero narrow-item crossings)
  const maxAllowedCross = Math.max(1, Math.floor(colItems.length * 0.02));
  if (minCross > maxAllowedCross) {
    return { isTwoCol: false, splitX: null, leftItems: items, rightItems: [], fullWidthHeaderItems: [] };
  }

  // Find the widest contiguous band achieving minCross (preferring closest to center on ties)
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

  // Verify both sides have genuine content (note: last page of an exam may have only 1 question in right col!)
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

  // Crossing items near the top are full-width headings (e.g. "İÇERİK YÖNETİM SİSTEMLERİ"); keep them separate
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
 * Converts a non-answer-key page into ordered text lines (left column completely before right column),
 * stripping boilerplate and repeating header/footer lines.
 * Also handles an inline Answer Key section appearing at the bottom of a question page.
 */
function reconstructQuestionPage(page, repeatingHeaders) {
  const cleanLineList = (lines) =>
    lines
      .filter((ln) => ln.text && !isBoilerplateLine(ln.text) && !repeatingHeaders.has(ln.text))
      .filter((ln) => !/^\s*[A-D]\s*$/.test(ln.text));

  // Check if an Answer Key header appears partway down this page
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
    const leftLines = cleanLineList(buildLines(col.leftItems, 3));
    const rightLines = cleanLineList(buildLines(col.rightItems, 3));
    orderedLines = [...leftLines, ...rightLines];
  } else {
    orderedLines = cleanLineList(buildLines(questionItems, 3));
  }

  return {
    lines: orderedLines.map((l) => l.text),
    isTwoCol: col.isTwoCol,
    inlineKey,
    inlineKeyFound,
    hasImages: page.hasImages,
  };
}

// ---------------------------------------------------------------------------
// Question & Option Block Parsing
// ---------------------------------------------------------------------------

/**
 * Splits body lines into numbered question blocks: { number, block, hasPageImages }.
 * Handles: "1. ...", "1) ...", "1- ...", "Soru 1: ...", "Q1. ...".
 */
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

  // Select longest sequential chain starting at 1 (or first candidate if 1 is absent)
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

// Line-start option marker: accepts empty text after A) (e.g. image/icon options!)
const OPT_LINE_RE = /^(\s*(?:\(([A-Ea-e])\)|([A-Ea-e])\)|([A-Ea-e])\.(?=\s|$))\s*)(.*)$/;
// Inline option marker on the same line: requires text after A)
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

  const clean = (s) => s.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();

  // Pass 1: Look for line-start option markers (handles empty-text image options cleanly!)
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

  // Pass 2: If fewer than 2 line-start options found, look for inline options (e.g. "A) foo B) bar C) baz")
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
    const stem = clean(text);
    const hasImage = hasPageImages && IMAGE_CUE_RE.test(stem);
    return { text: stem, options: [], correct, hasImage };
  }

  const stem = clean(text.slice(0, best[0].start));
  const options = best.map((mk, k) => ({
    key: mk.letter,
    text: clean(text.slice(mk.end, k + 1 < best.length ? best[k + 1].start : text.length)),
    explanation: '',
  }));

  const hasEmptyOption = options.some((o) => !o.text);
  const hasImage = hasEmptyOption || (hasPageImages && IMAGE_CUE_RE.test(stem));

  return { text: stem, options, correct, hasImage };
}

// ---------------------------------------------------------------------------
// Classic text-only API (kept exported & compatible for unit tests / fallback)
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
    };
  });

  const warnings = [];
  const noOpts = questions.filter((q) => q.options.length < 2).length;
  const noKey = questions.filter((q) => !q.correct).length;
  const imgCount = questions.filter((q) => q.hasImage).length;
  if (!questions.length) warnings.push('no_questions');
  if (noOpts) warnings.push({ code: 'no_options', n: noOpts });
  if (questions.length && !hasKeyFlag && noKey) warnings.push({ code: 'no_key', n: noKey });
  else if (noKey) warnings.push({ code: 'missing_correct', n: noKey });
  if (imgCount) warnings.push({ code: 'has_images', n: imgCount });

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

/**
 * Full structured PDF parser.
 * Takes pre-extracted coordinate pages (also callable directly in tests without a PDF file!)
 * and returns { title, booklets: [{ label, code, questions, warnings, hasKey }], questions, warnings, hasKey }.
 */
function parseStructuredPages(rawPages, fallbackTitle = 'Test') {
  const bodyFontSize = computeBodyFontSize(rawPages);

  // Filter watermarks & margins on every page
  const filteredPages = rawPages.map((pg) => {
    const f = filterPageItems(pg, bodyFontSize);
    return { ...pg, ...f };
  });

  const repeatingHeaders = findRepeatingHeaderFooterTexts(filteredPages);

  // Pick a clean title from page 1 if available
  const detectedTitle = filteredPages.find((p) => p.titleCandidate)?.titleCandidate || '';

  // Partition pages into booklets (handles A/B Grubu separated by answer key OR by Q1 reset)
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
        // Completing an answer key finishes this booklet; next question page starts a new booklet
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

    // Detect reset back to Q1 (or explicit booklet letter switch with Q1) -> start a new booklet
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

  // Attach any trailing answer keys (e.g., when both Booklet A & Booklet B keys sit at the very end)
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

  // Build questions for each booklet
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

/** Main entry point for local offline PDF parsing from a Buffer. */
async function parsePdfDocument(buffer, fileName = 'Test') {
  const rawPages = await extractPdfPages(buffer);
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

/** Legacy helper kept for scripts/diagnostics: returns reconstructed text across pages. */
async function parsePdfBuffer(buffer) {
  const rawPages = await extractPdfPages(buffer);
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
};

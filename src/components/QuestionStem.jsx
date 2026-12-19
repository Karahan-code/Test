import { useApp } from '../i18n';
import { formatStemForDisplay } from '../utils';

const ROMAN_ITEM_RE = /^((?:I|II|III|IV|V|VI|VII|VIII|IX|X)\s*[.)-])\s+(.*)$/;
const BULLET_OR_NUM_ITEM_RE = /^((?:\d{1,2})\s*[.)]|[•●▪▸\-–—])\s+(.*)$/;
const ITEM_PREFIX_RE = /^((?:I|II|III|IV|V|VI|VII|VIII|IX|X)\s*[.)-]|(?:\d{1,2})\s*[.)]|[•●▪▸\-–—])\s+(.*)$/;

/**
 * Renders question stems with whitespace-pre-line and comfortable line height.
 * When a question contains itemized lines (2+ Roman items like I./II./III. or bullet items • ...)
 * followed by a final question prompt, displays the items cleanly stacked line-by-line
 * in normal weight and keeps the final question sentence bold below a subtle gap.
 * Single-line historical names like "III. Selim dönemi..." stay normal bold headings!
 */
export function QuestionStem({ text, flagged, flagIcon }) {
  const { c } = useApp();
  const formatted = formatStemForDisplay(text);
  const paragraphs = formatted
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const allLines = formatted.split('\n').map((ln) => ln.trim()).filter(Boolean);
  const romanLineCount = allLines.filter((ln) => ROMAN_ITEM_RE.test(ln)).length;
  const hasBulletOrNumItems = allLines.some((ln) => BULLET_OR_NUM_ITEM_RE.test(ln));
  const hasItemizedLines = romanLineCount >= 2 || hasBulletOrNumItems;
  const isItemLine = (ln) => (romanLineCount >= 2 && ROMAN_ITEM_RE.test(ln)) || BULLET_OR_NUM_ITEM_RE.test(ln);

  // Single simple paragraph with no itemized list
  if (!hasItemizedLines && paragraphs.length <= 1) {
    return (
      <h2 className={`mb-6 whitespace-pre-line text-[22px] font-bold leading-relaxed ${c.text}`}>
        {flagged && flagIcon}
        {formatted}
      </h2>
    );
  }

  // Multi-paragraph or itemized stem (e.g. I. / II. / III. / IV. + final bold question prompt)
  return (
    <div className={`mb-6 space-y-3.5 ${c.text}`}>
      {paragraphs.map((para, pIdx) => {
        const isLast = pIdx === paragraphs.length - 1;
        const lines = para.split('\n').map((l) => l.trim()).filter(Boolean);
        const allItems = lines.length >= 1 && lines.every((l) => isItemLine(l));

        if (allItems) {
          return (
            <div key={pIdx} className="space-y-1.5 text-[17px] font-normal leading-relaxed">
              {lines.map((ln, lIdx) => {
                const m = ln.match(ITEM_PREFIX_RE);
                if (!m) {
                  return (
                    <div key={lIdx} className="whitespace-pre-line">
                      {ln}
                    </div>
                  );
                }
                return (
                  <div key={lIdx} className="flex items-baseline gap-2.5">
                    {pIdx === 0 && lIdx === 0 && flagged && flagIcon}
                    <span className={`min-w-[24px] flex-none font-semibold ${c.sub}`}>{m[1]}</span>
                    <span className="flex-1 whitespace-pre-line">{m[2]}</span>
                  </div>
                );
              })}
            </div>
          );
        }

        // Mixed paragraph containing some itemized lines
        if (lines.some((l) => isItemLine(l))) {
          return (
            <div key={pIdx} className="space-y-1.5 text-[17px] leading-relaxed">
              {lines.map((ln, lIdx) => {
                const m = isItemLine(ln) ? ln.match(ITEM_PREFIX_RE) : null;
                if (m) {
                  return (
                    <div key={lIdx} className="flex items-baseline gap-2.5 font-normal">
                      {pIdx === 0 && lIdx === 0 && flagged && flagIcon}
                      <span className={`min-w-[24px] flex-none font-semibold ${c.sub}`}>{m[1]}</span>
                      <span className="flex-1 whitespace-pre-line">{m[2]}</span>
                    </div>
                  );
                }
                const isLastLine = isLast && lIdx === lines.length - 1;
                return (
                  <div
                    key={lIdx}
                    className={`whitespace-pre-line ${isLastLine ? 'pt-2 text-[20px] font-bold leading-snug' : 'font-normal'}`}
                  >
                    {pIdx === 0 && lIdx === 0 && flagged && flagIcon}
                    {ln}
                  </div>
                );
              })}
            </div>
          );
        }

        // Final question prompt paragraph -> bold; preceding setup paragraph -> medium weight
        return (
          <p
            key={pIdx}
            className={`whitespace-pre-line ${
              isLast ? 'text-[20px] font-bold leading-snug' : 'text-[17px] font-normal leading-relaxed'
            }`}
          >
            {pIdx === 0 && flagged && flagIcon}
            {para}
          </p>
        );
      })}
    </div>
  );
}

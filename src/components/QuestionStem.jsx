import { useApp } from '../i18n';
import { formatStemForDisplay, getQuizFontStyle } from '../utils';
import { RichQuestionText } from './RichQuestionText';

const ROMAN_ITEM_RE = /^((?:I|II|III|IV|V|VI|VII|VIII|IX|X)\s*[.)-])\s+(.*)$/;
const BULLET_OR_NUM_ITEM_RE = /^((?:\d{1,2})\s*[.)]|[•●▪▸\-–—])\s+(.*)$/;
const ITEM_PREFIX_RE = /^((?:I|II|III|IV|V|VI|VII|VIII|IX|X)\s*[.)-]|(?:\d{1,2})\s*[.)]|[•●▪▸\-–—])\s+(.*)$/;

/**
 * Renders question stems with whitespace-pre-line, safe inline rich formatting (<u> / <b>),
 * 4-step font scaling (sm/md/lg/xl), and clean multi-line formatting for itemized Roman/bullet stems.
 */
export function QuestionStem({ text, flagged, flagIcon, fontSize }) {
  const { c, settings } = useApp();
  const fs = getQuizFontStyle(fontSize || settings?.quizFontSize || 'md');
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
      <h2 className={`mb-6 whitespace-pre-line font-bold ${fs.stemCls} ${c.text}`}>
        {flagged && flagIcon}
        <RichQuestionText text={formatted} />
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
            <div key={pIdx} className={`space-y-1.5 font-normal ${fs.stemItemCls}`}>
              {lines.map((ln, lIdx) => {
                const m = ln.match(ITEM_PREFIX_RE);
                if (!m) {
                  return (
                    <div key={lIdx} className="whitespace-pre-line">
                      <RichQuestionText text={ln} />
                    </div>
                  );
                }
                return (
                  <div key={lIdx} className="flex items-baseline gap-2.5">
                    {pIdx === 0 && lIdx === 0 && flagged && flagIcon}
                    <span className={`min-w-[24px] flex-none font-semibold ${c.sub}`}>{m[1]}</span>
                    <span className="flex-1 whitespace-pre-line">
                      <RichQuestionText text={m[2]} />
                    </span>
                  </div>
                );
              })}
            </div>
          );
        }

        // Mixed paragraph containing some itemized lines
        if (lines.some((l) => isItemLine(l))) {
          return (
            <div key={pIdx} className={`space-y-1.5 ${fs.stemItemCls}`}>
              {lines.map((ln, lIdx) => {
                const m = isItemLine(ln) ? ln.match(ITEM_PREFIX_RE) : null;
                if (m) {
                  return (
                    <div key={lIdx} className="flex items-baseline gap-2.5 font-normal">
                      {pIdx === 0 && lIdx === 0 && flagged && flagIcon}
                      <span className={`min-w-[24px] flex-none font-semibold ${c.sub}`}>{m[1]}</span>
                      <span className="flex-1 whitespace-pre-line">
                        <RichQuestionText text={m[2]} />
                      </span>
                    </div>
                  );
                }
                const isLastLine = isLast && lIdx === lines.length - 1;
                return (
                  <div
                    key={lIdx}
                    className={`whitespace-pre-line ${isLastLine ? `pt-2 font-bold ${fs.stemCls}` : 'font-normal'}`}
                  >
                    {pIdx === 0 && lIdx === 0 && flagged && flagIcon}
                    <RichQuestionText text={ln} />
                  </div>
                );
              })}
            </div>
          );
        }

        // Regular prose paragraph: keep final prompt bold, preceding context slightly lighter if itemized exists
        return (
          <p
            key={pIdx}
            className={`whitespace-pre-line ${
              isLast || !hasItemizedLines ? `font-bold ${fs.stemCls}` : `font-normal ${fs.stemItemCls}`
            }`}
          >
            {pIdx === 0 && flagged && flagIcon}
            <RichQuestionText text={para} />
          </p>
        );
      })}
    </div>
  );
}

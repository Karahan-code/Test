import { Fragment } from 'react';

/**
 * Safe Rich Question Text Renderer (NO dangerouslySetInnerHTML).
 * Parses ONLY `<u>...</u>` and `<b>...</b>` inline tags (including nested combinations
 * like `<b><u>değildir</u></b>`), treating every other character / tag strictly as
 * escaped plain React text.
 */
export function parseSafeInlineNodes(input) {
  const text = String(input || '');
  if (!text) return [];
  if (!text.includes('<')) return [{ type: 'text', value: text }];

  const tokenRe = /<(\/?)(u|b)>/gi;
  const root = { type: 'root', children: [] };
  const stack = [root];
  let lastIdx = 0;
  let match;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      stack[stack.length - 1].children.push({
        type: 'text',
        value: text.slice(lastIdx, match.index),
      });
    }
    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();

    if (!isClose) {
      const node = { type: tag, children: [] };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    } else {
      // Find matching open tag in stack; ignore unmatched closing tags safely
      let openIdx = -1;
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].type === tag) {
          openIdx = i;
          break;
        }
      }
      if (openIdx >= 1) {
        stack.length = openIdx;
      } else {
        stack[stack.length - 1].children.push({ type: 'text', value: match[0] });
      }
    }
    lastIdx = tokenRe.lastIndex;
  }

  if (lastIdx < text.length) {
    stack[stack.length - 1].children.push({
      type: 'text',
      value: text.slice(lastIdx),
    });
  }

  return root.children;
}

function renderNodes(nodes, keyPrefix = 'n') {
  return nodes.map((node, i) => {
    const key = `${keyPrefix}-${i}`;
    if (node.type === 'text') return <Fragment key={key}>{node.value}</Fragment>;
    if (node.type === 'u') {
      return (
        <u key={key} className="underline underline-offset-4 decoration-[1.5px]">
          {renderNodes(node.children, key)}
        </u>
      );
    }
    if (node.type === 'b') {
      return (
        <strong key={key} className="font-bold">
          {renderNodes(node.children, key)}
        </strong>
      );
    }
    return <Fragment key={key}>{renderNodes(node.children || [], key)}</Fragment>;
  });
}

export function RichQuestionText({ text, className = '' }) {
  const nodes = parseSafeInlineNodes(text);
  if (!className) return <>{renderNodes(nodes)}</>;
  return <span className={className}>{renderNodes(nodes)}</span>;
}

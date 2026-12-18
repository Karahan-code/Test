import { LETTERS, uid } from './utils';

/**
 * Asks the AI (via the main process, parallel 5-question chunks) to fill missing hints / explanations
 * (and correct answers when unknown). Supports live onProgress({ done, total }) callback!
 * Returns { questions, filled, guessed } — existing content is never overwritten.
 */
export async function enrichWithAI({ api, ai, questions, onlyIds, onProgress }) {
  const targets = questions.filter(
    (q) =>
      (!onlyIds || onlyIds.includes(q.id)) &&
      q.text &&
      q.options.length >= 2 &&
      (!q.hint || !q.explanation || !q.correct || q.options.some((o) => !o.explanation))
  );
  if (!targets.length) return { questions, filled: 0, guessed: 0 };

  const jobId = uid();
  let off = null;
  if (typeof onProgress === 'function' && typeof api.onAiProgress === 'function') {
    off = api.onAiProgress((info) => {
      if (info?.jobId === jobId) onProgress(info);
    });
  }

  let res;
  try {
    res = await api.aiEnrich({ ai, questions: targets, jobId });
  } finally {
    if (off) off();
  }

  if (!res?.ok) throw new Error(res?.error || 'AI enrichment failed');
  const byId = new Map((res.items || []).map((i) => [i.id, i]));
  let filled = 0;
  let guessed = 0;
  const out = questions.map((q) => {
    const it = byId.get(q.id);
    if (!it) return q;
    const n = { ...q, options: q.options.map((o) => ({ ...o })) };
    let changed = false;
    if (!n.hint && it.hint) (n.hint = it.hint), (changed = true);
    if (!n.explanation && it.explanation) (n.explanation = it.explanation), (changed = true);
    if (!n.correct && it.correct && LETTERS.includes(it.correct) && n.options.some((o) => o.key === it.correct)) {
      n.correct = it.correct;
      guessed++;
      changed = true;
    }
    n.options.forEach((o) => {
      if (!o.explanation && it.options?.[o.key]) {
        o.explanation = String(it.options[o.key]);
        changed = true;
      }
    });
    if (changed) filled++;
    return n;
  });
  return { questions: out, filled, guessed };
}

'use strict';
const LETTERS = ['A', 'B', 'C', 'D', 'E'];

const DEFAULT_MODELS = { gemini: 'gemini-2.5-flash', openai: 'gpt-4o-mini' };

async function callLLM(ai, system, user) {
  const provider = ai.provider === 'openai' ? 'openai' : 'gemini';
  const model = (ai.model || '').trim() || DEFAULT_MODELS[provider];
  if (!ai.apiKey) throw new Error('Missing API key');

  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message || `Gemini HTTP ${res.status}`);
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('');
    if (!text) throw new Error('Empty response from Gemini');
    return text;
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `OpenAI HTTP ${res.status}`);
  const text = json?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty response from OpenAI');
  return text;
}

function parseJson(text) {
  let s = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(s);
  } catch {
    const a = s.indexOf('{');
    const b = s.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
    throw new Error('AI returned invalid JSON');
  }
}

const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

function normalizeQuestion(q, i) {
  const options = (Array.isArray(q.options) ? q.options : [])
    .slice(0, 5)
    .map((o, idx) => ({
      key: LETTERS[idx],
      text: str(typeof o === 'string' ? o : o?.text),
      explanation: str(typeof o === 'object' ? o?.explanation : ''),
    }))
    .filter((o) => o.text);
  options.forEach((o, idx) => (o.key = LETTERS[idx]));
  let correct = str(q.correct).toUpperCase().replace(/[^A-E]/g, '').slice(0, 1) || null;
  if (correct && !options.some((o) => o.key === correct)) correct = null;
  return {
    number: Number(q.number) || i + 1,
    text: str(q.text),
    options,
    correct,
    hint: str(q.hint),
    explanation: str(q.explanation),
    correctInferred: !!q.correctInferred,
  };
}

const PARSE_SYSTEM = `You convert multiple-choice exam text extracted from a PDF into clean structured JSON.
The text may come from a two-column layout, so lines of different columns can be interleaved: reconstruct the logical order.
Rules:
- Keep the ORIGINAL language of the document for every field. Never translate.
- Options are labelled A-E (use only the options that exist). Remove the labels from the option text.
- If an answer key exists (in the text or in the ANSWER KEY section), use it for "correct".
- If there is no answer key, determine the most likely correct answer yourself and set "correctInferred": true.
- "hint": one short guiding clue (max 20 words) that helps the student think, WITHOUT revealing or naming the answer.
- "explanation": 1-2 sentences explaining why the correct answer is right.
- Each option "explanation": one concise sentence saying why that option is correct or incorrect.
- Ignore headers, footers, page numbers and instructions that are not questions.
Return ONLY a JSON object: {"title": string, "questions": [{"number": int, "text": string, "options": [{"key": "A", "text": string, "explanation": string}], "correct": "A"|null, "correctInferred": boolean, "hint": string, "explanation": string}]}`;

function chunkText(text, size = 14000, overlap = 1200) {
  if (text.length <= size * 1.6) return [text];
  const chunks = [];
  let pos = 0;
  while (pos < text.length) {
    let end = Math.min(text.length, pos + size);
    if (end < text.length) {
      const nl = text.lastIndexOf('\n', end);
      if (nl > pos + size * 0.6) end = nl;
    }
    chunks.push(text.slice(pos, end));
    if (end >= text.length) break;
    pos = Math.max(end - overlap, pos + 1);
  }
  return chunks;
}

async function parseWithAI(ai, text, keyText) {
  const chunks = chunkText(text);
  const all = [];
  let title = '';
  for (const chunk of chunks) {
    const user =
      (keyText ? `ANSWER KEY SECTION:\n${keyText}\n\n` : '') +
      `EXAM TEXT${chunks.length > 1 ? ' (a part of a longer document; the first and last question may be cut off - skip incomplete ones)' : ''}:\n${chunk}`;
    const out = parseJson(await callLLM(ai, PARSE_SYSTEM, user));
    if (!title && out.title) title = str(out.title);
    (out.questions || []).forEach((q, i) => all.push(normalizeQuestion(q, i)));
  }
  // de-duplicate (chunk overlaps) by number + text prefix
  const seen = new Set();
  const questions = all
    .filter((q) => q.text && q.options.length >= 2)
    .filter((q) => {
      const k = `${q.number}|${q.text.slice(0, 40).toLowerCase()}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.number - b.number);
  return { title, questions };
}

const ENRICH_SYSTEM = `You help students study multiple-choice questions.
For each question, write content in the SAME language as that question (do not translate).
Return ONLY JSON: {"items": [{"id": string, "correct": "A"|null, "hint": string, "explanation": string, "options": {"A": string, "B": string}}]}
- "hint": one short guiding clue (max 20 words) that nudges toward the answer WITHOUT revealing it or naming an option letter.
- "explanation": 1-2 sentences on why the correct answer is right.
- "options": for EACH option key, ONE concise sentence saying why that option is correct or incorrect.
- "correct": only fill when the question's correct answer is unknown (null in input); otherwise echo the given one.`;

async function enrichQuestions(ai, questions) {
  const results = [];
  const BATCH = 8;
  for (let i = 0; i < questions.length; i += BATCH) {
    const slice = questions.slice(i, i + BATCH).map((q) => ({
      id: q.id,
      text: q.text,
      options: q.options.map((o) => ({ key: o.key, text: o.text })),
      correct: q.correct || null,
    }));
    const out = parseJson(await callLLM(ai, ENRICH_SYSTEM, JSON.stringify(slice)));
    for (const it of out.items || []) {
      results.push({
        id: String(it.id),
        correct: str(it.correct).toUpperCase().slice(0, 1) || null,
        hint: str(it.hint),
        explanation: str(it.explanation),
        options: it.options && typeof it.options === 'object' ? it.options : {},
      });
    }
  }
  return results;
}

async function parsePdfBinaryWithGemini(ai, buffer) {
  const model = (ai.model || '').trim() || DEFAULT_MODELS.gemini;
  if (!ai.apiKey) throw new Error('Missing API key');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: PARSE_SYSTEM }] },
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: 'application/pdf', data: buffer.toString('base64') } },
            { text: 'Extract every multiple-choice question, options, answer key (if present), hints, and explanations from this PDF.' },
          ],
        },
      ],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `Gemini HTTP ${res.status}`);
  const text = (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  if (!text) throw new Error('Empty response from Gemini');
  const out = parseJson(text);
  const questions = (out.questions || [])
    .map((q, i) => normalizeQuestion(q, i))
    .filter((q) => q.text && q.options.length >= 2)
    .sort((a, b) => a.number - b.number);
  return { title: str(out.title), questions };
}

module.exports = { parseWithAI, parsePdfBinaryWithGemini, enrichQuestions, callLLM };

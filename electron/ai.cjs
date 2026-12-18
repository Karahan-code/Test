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
    .filter((o) => o.text || q.hasImage);
  options.forEach((o, idx) => (o.key = LETTERS[idx]));
  let correct = str(q.correct).toUpperCase().replace(/[^A-E]/g, '').slice(0, 1) || null;
  if (correct && !options.some((o) => o.key === correct)) correct = null;
  const hasImage = !!q.hasImage || options.some((o) => !o.text);
  return {
    number: Number(q.number) || i + 1,
    text: str(q.text),
    options,
    correct,
    hint: str(q.hint),
    explanation: str(q.explanation),
    correctInferred: !!q.correctInferred,
    hasImage,
  };
}

function normalizeBookletsResponse(out, fallbackTitle) {
  const title = str(out?.title) || fallbackTitle || 'Test';
  const rawBooklets =
    Array.isArray(out?.booklets) && out.booklets.length
      ? out.booklets
      : Array.isArray(out?.questions)
        ? [{ label: '', questions: out.questions }]
        : [];

  const booklets = rawBooklets
    .map((b, idx) => {
      const questions = (Array.isArray(b.questions) ? b.questions : [])
        .map((q, i) => normalizeQuestion(q, i))
        .filter((q) => q.text && q.options.length >= 2)
        .sort((a, b2) => a.number - b2.number);
      const hasImageCount = questions.filter((q) => q.hasImage).length;
      const missingKeyCount = questions.filter((q) => !q.correct).length;
      const warnings = [];
      if (missingKeyCount) warnings.push({ code: 'missing_correct', n: missingKeyCount });
      if (hasImageCount) warnings.push({ code: 'has_images', n: hasImageCount });
      return {
        label: str(b.label) || `Group ${idx + 1}`,
        code: str(b.code).toUpperCase().slice(0, 1) || null,
        questions,
        warnings,
        hasKey: questions.some((q) => !!q.correct),
      };
    })
    .filter((b) => b.questions.length > 0);

  return {
    title,
    booklets,
    questions: booklets[0]?.questions || [],
    warnings: booklets[0]?.warnings || [],
    hasKey: booklets[0]?.hasKey || false,
  };
}

const MULTIMODAL_PDF_SYSTEM = `You are an expert exam digitizer. Convert the attached exam PDF directly into strict structured JSON.

CRITICAL RULES:
1. Layout & noise: Many exam PDFs (such as Turkish AÖF / ÖSYM exams) use a TWO-COLUMN layout with diagonal watermarks, headers, footers, copyright notices, and page numbers. Read the left column completely from top to bottom BEFORE reading the right column on each page. Completely ignore watermarks, headers, footers, and copyright text.
2. Language & spelling: Keep the EXACT ORIGINAL language of the PDF (e.g., Turkish or English) for EVERY field including hints and explanations. Never translate. Fix any font/encoding artifacts visually so Turkish characters (ç, ğ, ı, İ, ö, ş, ü) are accurate.
3. Answer keys: Carefully read the PDF's answer key — including HORIZONTAL TWO-ROW TABLES (e.g., row of numbers "1 2 3 ... 20" above a row of letters "A B A D ...") as well as classic formats ("1-A", "1. A"). Match each question number to its EXACT answer key letter. If no answer key exists in the PDF, infer the best answer and set "correctInferred": true.
4. Multiple booklets: If the PDF contains multiple exam booklets (e.g., "A Grubu" with questions 1..20 + A Grubu Cevap Anahtarı followed by "B Grubu" with questions 1..20 + B Grubu Cevap Anahtarı), place each booklet as a separate object inside "booklets" with its exact "label" (e.g. "A Grubu", "B Grubu") and match each booklet to its own answer key! If there is only one exam in the PDF, return a 1-element "booklets" array.
5. Visual / icon / image questions: If a question stem or its options contain icons, diagrams, or images, set "hasImage": true and describe the icon/image concisely in the question or option text so the student understands it.
6. Study aids:
   - "hint": one concise guiding clue (max 20 words) that helps the student think WITHOUT revealing or naming the answer.
   - "explanation": 1-2 sentences explaining why the correct answer is right.
   - Each option "explanation": one concise sentence explaining why that specific option is right or wrong.

Return ONLY valid JSON matching this exact schema:
{
  "title": "string",
  "booklets": [
    {
      "label": "A Grubu",
      "code": "A",
      "questions": [
        {
          "number": 1,
          "text": "string",
          "options": [
            {"key": "A", "text": "string", "explanation": "string"}
          ],
          "correct": "A",
          "correctInferred": false,
          "hasImage": false,
          "hint": "string",
          "explanation": "string"
        }
      ]
    }
  ]
}`;

const MULTIMODAL_USER_PROMPT =
  'Extract every multiple-choice question, options A–E, exact answer key values, non-spoiling hints, and brief per-option explanations from this PDF into the required JSON schema.';

/**
 * Multimodal PDF parsing with Google Gemini: sends the raw PDF directly via inlineData (base64).
 */
async function parsePdfWithGemini(ai, buffer) {
  const model = (ai.model || '').trim() || DEFAULT_MODELS.gemini;
  if (!ai.apiKey) throw new Error('Missing API key');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: MULTIMODAL_PDF_SYSTEM }] },
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: 'application/pdf', data: buffer.toString('base64') } },
            { text: MULTIMODAL_USER_PROMPT },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json',
        maxOutputTokens: 65536,
      },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `Gemini HTTP ${res.status}`);
  const text = (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  if (!text) throw new Error('Empty response from Gemini');
  return parseJson(text);
}

/**
 * Multimodal PDF parsing with OpenAI:
 * 1) Tries native PDF file input (type: "file", application/pdf base64).
 * 2) If the model/endpoint rejects raw PDF files, renders pages to PNG images and sends image_url blocks.
 */
async function parsePdfWithOpenAI(ai, buffer, fileName, renderPagesToPng) {
  const model = (ai.model || '').trim() || DEFAULT_MODELS.openai;
  if (!ai.apiKey) throw new Error('Missing API key');

  const callChat = async (userContent) => {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        max_tokens: 16384,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: MULTIMODAL_PDF_SYSTEM },
          { role: 'user', content: userContent },
        ],
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json?.error?.message || `OpenAI HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const text = json?.choices?.[0]?.message?.content;
    if (!text) throw new Error('Empty response from OpenAI');
    return parseJson(text);
  };

  try {
    return await callChat([
      {
        type: 'file',
        file: {
          filename: fileName || 'exam.pdf',
          file_data: `data:application/pdf;base64,${buffer.toString('base64')}`,
        },
      },
      { type: 'text', text: MULTIMODAL_USER_PROMPT },
    ]);
  } catch (err) {
    // Fallback to rendered PNG page images if the model does not support raw PDF file blocks
    if (typeof renderPagesToPng === 'function' && err.status && err.status >= 400 && err.status < 500) {
      const pngs = await renderPagesToPng(buffer);
      if (pngs?.length) {
        const parts = [
          { type: 'text', text: MULTIMODAL_USER_PROMPT },
          ...pngs.map((url) => ({ type: 'image_url', image_url: { url, detail: 'high' } })),
        ];
        return await callChat(parts);
      }
    }
    throw err;
  }
}

/**
 * Primary Smart AI PDF entry point: always sends the actual PDF (multimodal), never locally extracted raw text.
 */
async function parsePdfMultimodalWithAI(ai, buffer, fileName, renderPagesToPng) {
  const provider = ai.provider === 'openai' ? 'openai' : 'gemini';
  const fallbackTitle = String(fileName || 'Test').replace(/\.pdf$/i, '');
  const raw =
    provider === 'openai'
      ? await parsePdfWithOpenAI(ai, buffer, fileName, renderPagesToPng)
      : await parsePdfWithGemini(ai, buffer);
  return normalizeBookletsResponse(raw, fallbackTitle);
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

module.exports = { parsePdfMultimodalWithAI, enrichQuestions, callLLM };

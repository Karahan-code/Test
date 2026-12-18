'use strict';
/**
 * Multi-provider Smart AI client supporting:
 *  - Google Gemini (multimodal raw PDF via inlineData)
 *  - OpenRouter (OpenAI-compatible; free & paid models; multimodal PDF for PDF-capable models, clean text for text-only)
 *  - Groq (OpenAI-compatible; fast free-tier text models)
 *  - OpenAI (native PDF file / PNG fallback for multimodal models, clean text for text-only)
 *  - Ollama (100% local, keyless via http://localhost:11434)
 */

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

const DEFAULT_MODELS = {
  gemini: 'gemini-2.5-flash',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  groq: 'llama-3.3-70b-versatile',
  openai: 'gpt-4o-mini',
  ollama: '',
};

const OPENAI_COMPAT_BASES = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
};

const CURATED = {
  gemini: [
    { id: 'gemini-2.5-flash', tier: 'free', capability: 'pdf', isDefault: true },
    { id: 'gemini-2.5-flash-lite', tier: 'free', capability: 'pdf' },
    { id: 'gemini-2.0-flash', tier: 'free', capability: 'pdf' },
    { id: 'gemini-2.5-pro', tier: 'free_limited', capability: 'pdf' },
  ],
  openrouter: [
    { id: 'meta-llama/llama-3.3-70b-instruct:free', tier: 'free', capability: 'text', isDefault: true },
    { id: 'deepseek/deepseek-r1:free', tier: 'free', capability: 'text' },
    { id: 'qwen/qwen-2.5-72b-instruct:free', tier: 'free', capability: 'text' },
    { id: 'mistralai/mistral-small-3.1-24b-instruct:free', tier: 'free', capability: 'text' },
    { id: 'google/gemini-2.5-flash', tier: 'paid', capability: 'pdf' },
    { id: 'openai/gpt-4o-mini', tier: 'paid', capability: 'text' },
    { id: 'anthropic/claude-sonnet-4', tier: 'paid', capability: 'text' },
  ],
  groq: [
    { id: 'llama-3.3-70b-versatile', tier: 'free', capability: 'text', isDefault: true },
    { id: 'llama-3.1-8b-instant', tier: 'free', capability: 'text' },
    { id: 'qwen-qwq-32b', tier: 'free', capability: 'text' },
    { id: 'gemma2-9b-it', tier: 'free', capability: 'text' },
  ],
  openai: [
    { id: 'gpt-4o-mini', tier: 'paid', capability: 'pdf', isDefault: true },
    { id: 'gpt-4o', tier: 'paid', capability: 'pdf' },
    { id: 'gpt-4.1-mini', tier: 'paid', capability: 'pdf' },
  ],
  ollama: [],
};

const cleanBaseUrl = (url, fallback) => String(url || fallback).trim().replace(/\/+$/, '');
const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

function normalizeProvider(ai) {
  const p = String(ai?.provider || 'gemini').toLowerCase();
  if (p === 'openrouter' || p === 'groq' || p === 'openai' || p === 'ollama') return p;
  return 'gemini';
}

function isPdfCapableModel(provider, model) {
  const m = String(model || DEFAULT_MODELS[provider] || '').toLowerCase();
  if (provider === 'gemini') return true;
  if (provider === 'groq' || provider === 'ollama') return false;
  if (provider === 'openai') {
    return /^(gpt-4o|gpt-4\.1|gpt-5|o1|o3|o4)/.test(m);
  }
  if (provider === 'openrouter') {
    if (m.endsWith(':free')) return /^google\/gemini-/.test(m);
    return /^(google\/gemini-|anthropic\/claude-)/.test(m);
  }
  return false;
}

function isReasoningModel(model) {
  return /deepseek-r1|qwq|\bo1\b|\bo3\b/i.test(String(model || ''));
}

function parseJson(text) {
  // Strip <think>...</think> reasoning traces from models like DeepSeek-R1 and Qwen-QwQ
  let s = String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(s);
  } catch {
    const a = s.indexOf('{');
    const b = s.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
    throw new Error('AI returned invalid JSON');
  }
}

// ---------------------------------------------------------------------------
// Core LLM callers per provider
// ---------------------------------------------------------------------------

async function callGemini(ai, system, userParts, { maxOutputTokens = 8192, temperature = 0.2 } = {}) {
  const model = str(ai.model) || DEFAULT_MODELS.gemini;
  if (!ai.apiKey) throw new Error('Missing Gemini API key');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: userParts }],
      generationConfig: { temperature, responseMimeType: 'application/json', maxOutputTokens },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `Gemini HTTP ${res.status}`);
  const text = (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  if (!text) throw new Error('Empty response from Gemini');
  return text;
}

async function callOpenAICompat(ai, provider, system, userContent, { maxTokens = 8192, temperature = 0.2 } = {}) {
  const model = str(ai.model) || DEFAULT_MODELS[provider];
  if (!ai.apiKey) throw new Error(`Missing ${provider} API key`);
  const baseUrl = OPENAI_COMPAT_BASES[provider];
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${ai.apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/test-quiz-app';
    headers['X-Title'] = 'Test Quiz App';
  }

  const doPost = async (useJsonFormat) => {
    const body = {
      model,
      temperature,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userContent },
      ],
    };
    if (useJsonFormat) body.response_format = { type: 'json_object' };
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json?.error?.message || `${provider} HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const text = json?.choices?.[0]?.message?.content;
    if (!text) throw new Error(`Empty response from ${provider}`);
    return text;
  };

  const tryJsonMode = !isReasoningModel(model);
  try {
    return await doPost(tryJsonMode);
  } catch (err) {
    // Some free OpenRouter/Groq models reject response_format: json_object -> retry without it
    if (tryJsonMode && err.status === 400 && /response_format|json_object|json mode/i.test(err.message)) {
      return await doPost(false);
    }
    throw err;
  }
}

async function callOllama(ai, system, userText, { temperature = 0.2 } = {}) {
  const baseUrl = cleanBaseUrl(ai.baseUrl, 'http://localhost:11434');
  let model = str(ai.model);
  if (!model) {
    const list = await fetchOllamaModels(baseUrl);
    if (!list.length) throw new Error('No Ollama models found. Pull a model first (e.g. ollama pull llama3.2).');
    model = list[0].id;
  }
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      options: { temperature },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userText },
      ],
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Ollama HTTP ${res.status}`);
  const text = json?.message?.content;
  if (!text) throw new Error('Empty response from Ollama');
  return text;
}

async function callLLM(ai, system, userText, opts = {}) {
  const provider = normalizeProvider(ai);
  if (provider === 'gemini') return callGemini(ai, system, [{ text: userText }], opts);
  if (provider === 'ollama') return callOllama(ai, system, userText, opts);
  return callOpenAICompat(ai, provider, system, userText, opts);
}

// ---------------------------------------------------------------------------
// Live Model Discovery (/models & Ollama /api/tags)
// ---------------------------------------------------------------------------

async function fetchOllamaModels(baseUrl) {
  const url = `${cleanBaseUrl(baseUrl, 'http://localhost:11434')}/api/tags`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
  const json = await res.json().catch(() => ({}));
  const list = Array.isArray(json.models) ? json.models : [];
  return list
    .map((m) => ({
      id: str(m.name || m.model),
      tier: 'local',
      capability: 'text',
    }))
    .filter((m) => m.id);
}

function mergeWithCurated(provider, discovered) {
  const curated = CURATED[provider] || [];
  const curatedMap = new Map(curated.map((m) => [m.id, m]));
  const seen = new Set();
  const freeList = [];
  const paidList = [];

  const push = (m) => {
    if (!m.id || seen.has(m.id)) return;
    seen.add(m.id);
    if (m.tier === 'free' || m.tier === 'free_limited' || m.tier === 'local') freeList.push(m);
    else paidList.push(m);
  };

  // Curated models first (preserving default ordering)
  for (const c of curated) push({ ...c });

  // Then live discovered models (free first, paid second)
  const extraFree = [];
  const extraPaid = [];
  for (const d of discovered) {
    if (seen.has(d.id)) continue;
    const base = curatedMap.get(d.id);
    const merged = base ? { ...base, ...d } : d;
    if (merged.tier === 'free' || merged.tier === 'free_limited' || merged.tier === 'local') extraFree.push(merged);
    else extraPaid.push(merged);
  }
  extraFree.sort((a, b) => a.id.localeCompare(b.id));
  extraPaid.sort((a, b) => a.id.localeCompare(b.id));
  extraFree.forEach(push);
  extraPaid.forEach(push);

  return [...freeList, ...paidList];
}

async function listProviderModels(ai) {
  const provider = normalizeProvider(ai);

  if (provider === 'ollama') {
    return fetchOllamaModels(ai.baseUrl);
  }

  if (provider === 'openrouter') {
    const headers = {};
    if (ai.apiKey) headers.Authorization = `Bearer ${ai.apiKey}`;
    const res = await fetch('https://openrouter.ai/api/v1/models', { headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message || `OpenRouter HTTP ${res.status}`);
    const data = Array.isArray(json.data) ? json.data : [];
    const discovered = data
      .map((m) => {
        const id = str(m.id);
        if (!id) return null;
        const pPrompt = m.pricing?.prompt;
        const pComp = m.pricing?.completion;
        const isFree =
          id.endsWith(':free') ||
          ((pPrompt === '0' || Number(pPrompt) === 0) && (pComp === '0' || Number(pComp) === 0));
        const modalities = Array.isArray(m.architecture?.input_modalities) ? m.architecture.input_modalities : [];
        const hasPdf = modalities.includes('file') || modalities.includes('pdf') || isPdfCapableModel('openrouter', id);
        return {
          id,
          name: str(m.name),
          tier: isFree ? 'free' : 'paid',
          capability: hasPdf ? 'pdf' : 'text',
        };
      })
      .filter(Boolean);
    return mergeWithCurated('openrouter', discovered);
  }

  if (provider === 'gemini') {
    if (!ai.apiKey) return [...CURATED.gemini];
    const url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
    const res = await fetch(url, { headers: { 'x-goog-api-key': ai.apiKey } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message || `Gemini HTTP ${res.status}`);
    const raw = Array.isArray(json.models) ? json.models : [];
    const discovered = raw
      .filter((m) => {
        const methods = m.supportedGenerationMethods || [];
        const id = str(m.name).replace(/^models\//, '');
        return (
          methods.includes('generateContent') &&
          /^gemini-/i.test(id) &&
          !/embedding|imagen|veo|tts|audio|live|aqa/i.test(id)
        );
      })
      .map((m) => {
        const id = str(m.name).replace(/^models\//, '');
        return {
          id,
          tier: /pro/i.test(id) ? 'free_limited' : 'free',
          capability: 'pdf',
        };
      });
    return mergeWithCurated('gemini', discovered);
  }

  if (provider === 'groq') {
    if (!ai.apiKey) return [...CURATED.groq];
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${ai.apiKey}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message || `Groq HTTP ${res.status}`);
    const data = Array.isArray(json.data) ? json.data : [];
    const discovered = data
      .map((m) => str(m.id))
      .filter((id) => id && !/whisper|tts|playai|orpheus|guard|safeguard/i.test(id))
      .map((id) => ({ id, tier: 'free', capability: 'text' }));
    return mergeWithCurated('groq', discovered);
  }

  if (provider === 'openai') {
    if (!ai.apiKey) return [...CURATED.openai];
    const res = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${ai.apiKey}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message || `OpenAI HTTP ${res.status}`);
    const data = Array.isArray(json.data) ? json.data : [];
    const discovered = data
      .map((m) => str(m.id))
      .filter(
        (id) =>
          /^(gpt-4|gpt-5|o1|o3|o4)/i.test(id) &&
          !/audio|realtime|transcribe|tts|search|image|dall|embedding|moderation/i.test(id)
      )
      .map((id) => ({
        id,
        tier: 'paid',
        capability: isPdfCapableModel('openai', id) ? 'pdf' : 'text',
      }));
    return mergeWithCurated('openai', discovered);
  }

  return [];
}

async function testProviderConnection(ai) {
  const provider = normalizeProvider(ai);
  if (provider === 'ollama') {
    const models = await fetchOllamaModels(ai.baseUrl);
    return { ok: true, count: models.length, models };
  }
  await callLLM(ai, 'Reply with the JSON object {"ok": true}.', 'ping', { maxOutputTokens: 64, maxTokens: 64 });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Response Normalization
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// PDF Parsing: Multimodal (PDF-capable) vs Clean-Text (Text-only providers)
// ---------------------------------------------------------------------------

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

const CLEAN_TEXT_SYSTEM = `You are an expert exam digitizer. Convert the cleaned exam text (extracted from a PDF with layout order already fixed) into strict structured JSON.

RULES:
1. Keep the EXACT ORIGINAL language of the exam (e.g., Turkish or English) for EVERY field including hints and explanations. Never translate. Fix any minor OCR/font typos if obvious.
2. Use the provided ANSWER KEY (when present) for "correct". If no answer key is given, infer the best answer and set "correctInferred": true.
3. If the exam contains multiple booklets (e.g., A Grubu and B Grubu), return each booklet separately in "booklets". Otherwise return a 1-element "booklets" array.
4. If any question has empty options or references an image/icon, set "hasImage": true.
5. Study aids:
   - "hint": one concise guiding clue (max 20 words) that helps the student think WITHOUT revealing or naming the answer.
   - "explanation": 1-2 sentences explaining why the correct answer is right.
   - Each option "explanation": one concise sentence explaining why that specific option is right or wrong.

Return ONLY valid JSON matching:
{
  "title": "string",
  "booklets": [
    {
      "label": "string",
      "code": "A",
      "questions": [
        {
          "number": 1,
          "text": "string",
          "options": [{"key": "A", "text": "string", "explanation": "string"}],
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

async function parsePdfMultimodal(ai, provider, buffer, fileName, renderPagesToPng) {
  if (provider === 'gemini') {
    const text = await callGemini(
      ai,
      MULTIMODAL_PDF_SYSTEM,
      [
        { inlineData: { mimeType: 'application/pdf', data: buffer.toString('base64') } },
        { text: MULTIMODAL_USER_PROMPT },
      ],
      { maxOutputTokens: 65536, temperature: 0.15 }
    );
    return parseJson(text);
  }

  // OpenAI or PDF-capable OpenRouter model: send native PDF file block, with PNG page fallback
  try {
    const text = await callOpenAICompat(
      ai,
      provider,
      MULTIMODAL_PDF_SYSTEM,
      [
        {
          type: 'file',
          file: {
            filename: fileName || 'exam.pdf',
            file_data: `data:application/pdf;base64,${buffer.toString('base64')}`,
          },
        },
        { type: 'text', text: MULTIMODAL_USER_PROMPT },
      ],
      { maxTokens: 16384, temperature: 0.15 }
    );
    return parseJson(text);
  } catch (err) {
    if (typeof renderPagesToPng === 'function' && err.status && err.status >= 400 && err.status < 500) {
      const pngs = await renderPagesToPng(buffer);
      if (pngs?.length) {
        const text = await callOpenAICompat(
          ai,
          provider,
          MULTIMODAL_PDF_SYSTEM,
          [
            { type: 'text', text: MULTIMODAL_USER_PROMPT },
            ...pngs.map((url) => ({ type: 'image_url', image_url: { url, detail: 'high' } })),
          ],
          { maxTokens: 16384, temperature: 0.15 }
        );
        return parseJson(text);
      }
    }
    throw err;
  }
}

async function parseCleanTextWithAI(ai, cleanText, localResult, fallbackTitle) {
  // If local parser already cleanly split booklets + answer keys, enrich/verify each booklet cleanly
  const localBooklets = localResult?.booklets || [];
  if (localBooklets.length && localBooklets.some((b) => b.questions.length > 0)) {
    const outBooklets = [];
    for (const bk of localBooklets) {
      if (!bk.questions.length) continue;
      // Process in batches of 10 questions so free-tier / local models never exceed token limits
      const BATCH = 10;
      const mergedQuestions = [];
      for (let i = 0; i < bk.questions.length; i += BATCH) {
        const slice = bk.questions.slice(i, i + BATCH).map((q) => ({
          number: q.number,
          text: q.text,
          options: q.options.map((o) => ({ key: o.key, text: o.text })),
          correct: q.correct || null,
          hasImage: !!q.hasImage,
        }));
        const userMsg = `Booklet: ${bk.label || 'Default'}\nQuestions & extracted answer key:\n${JSON.stringify(slice)}`;
        const raw = await callLLM(ai, CLEAN_TEXT_SYSTEM, userMsg, { maxTokens: 8192, temperature: 0.15 });
        const parsed = normalizeBookletsResponse(parseJson(raw), fallbackTitle);
        const batchQs = parsed.booklets[0]?.questions || [];
        // Preserve original answer key when local parser already found it cleanly
        const byNum = new Map(slice.map((s) => [s.number, s]));
        for (const q of batchQs) {
          const orig = byNum.get(q.number);
          if (orig?.correct && !q.correct) q.correct = orig.correct;
          if (orig?.hasImage) q.hasImage = true;
          mergedQuestions.push(q);
        }
      }
      const hasImageCount = mergedQuestions.filter((q) => q.hasImage).length;
      const missingKeyCount = mergedQuestions.filter((q) => !q.correct).length;
      const warnings = [];
      if (missingKeyCount) warnings.push({ code: 'missing_correct', n: missingKeyCount });
      if (hasImageCount) warnings.push({ code: 'has_images', n: hasImageCount });
      outBooklets.push({
        label: bk.label || 'Group 1',
        code: bk.code || null,
        questions: mergedQuestions.sort((a, b) => a.number - b.number),
        warnings,
        hasKey: mergedQuestions.some((q) => !!q.correct),
      });
    }
    if (outBooklets.length) {
      return {
        title: localResult.title || fallbackTitle,
        booklets: outBooklets,
        questions: outBooklets[0].questions,
        warnings: outBooklets[0].warnings,
        hasKey: outBooklets[0].hasKey,
      };
    }
  }

  // Fallback: send clean reconstructed full text directly
  const textSlice = String(cleanText || '').slice(0, 28000);
  const raw = await callLLM(ai, CLEAN_TEXT_SYSTEM, `EXAM TEXT:\n${textSlice}`, { maxTokens: 8192, temperature: 0.15 });
  return normalizeBookletsResponse(parseJson(raw), fallbackTitle);
}

/**
 * Smart PDF parser router:
 *  - PDF-capable model (Gemini, OpenAI multimodal, PDF-capable OpenRouter) -> sends actual raw PDF multimodal!
 *  - Text-only provider/model (Groq, Ollama, text-only OpenRouter) -> runs local coordinate parser first, then sends clean text to LLM!
 */
async function parsePdfWithAI(ai, { buffer, fileName, extractLocal, renderPagesToPng }) {
  const provider = normalizeProvider(ai);
  const model = str(ai.model) || DEFAULT_MODELS[provider];
  const fallbackTitle = String(fileName || 'Test').replace(/\.pdf$/i, '');

  if (isPdfCapableModel(provider, model)) {
    const raw = await parsePdfMultimodal(ai, provider, buffer, fileName, renderPagesToPng);
    return normalizeBookletsResponse(raw, fallbackTitle);
  }

  // Text-only model: extract clean coordinate-aware structured text locally first
  const { cleanText, localResult } = await extractLocal();
  if (!cleanText || cleanText.replace(/\s/g, '').length < 20) {
    throw new Error('No readable text found in PDF for text-only model. Switch to Google Gemini for scanned/image PDFs.');
  }
  return parseCleanTextWithAI(ai, cleanText, localResult, fallbackTitle);
}

// ---------------------------------------------------------------------------
// Question Hint & Explanation Enrichment
// ---------------------------------------------------------------------------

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
    const out = parseJson(await callLLM(ai, ENRICH_SYSTEM, JSON.stringify(slice), { maxTokens: 6144 }));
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

module.exports = {
  parsePdfWithAI,
  enrichQuestions,
  callLLM,
  listProviderModels,
  testProviderConnection,
  isPdfCapableModel,
};

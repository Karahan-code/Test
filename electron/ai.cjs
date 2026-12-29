'use strict';
/**
 * Multi-provider Smart AI client (v1.2.0):
 *  - Filters Gemini 2.5+ thinking parts (part.thought === true) before reading JSON.
 *  - Passes thinkingConfig: { thinkingBudget: 0 } on Flash/Flash-Lite models for fast structured JSON.
 *  - 2-Phase PDF pipeline:
 *      Phase 1: Fast extraction (booklets, questions, options A-E, correct/correctIndex, hasImage)
 *               with automatic per-booklet / page-slice splitting for large multi-booklet PDFs.
 *      Phase 2: Parallel hint & per-option explanation enrichment (5 questions per chunk, concurrency 3)
 *               with live progress callbacks.
 *  - Robust JSON parser supporting markdown fences, <think> blocks, outermost {} or [],
 *    flexible keys (booklets/tests/questions/root array, correct/correctIndex), and raw diagnostics.
 */

const { formatQuestionStem, isGarbledText, CANCELLED_Q_RE, loadMupdf } = require('./parser.cjs');

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

const DEFAULT_MODELS = {
  gemini: 'gemini-2.5-flash',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  groq: 'llama-3.3-70b-versatile',
  openai: 'gpt-4.1-mini',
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
    { id: 'gemini-2.5-pro', tier: 'paid', capability: 'pdf' },
    { id: 'gemini-3-flash-preview', tier: 'paid', capability: 'pdf' },
    { id: 'gemini-3-pro-preview', tier: 'paid', capability: 'pdf' },
    { id: 'gemini-2.0-pro-exp', tier: 'paid', capability: 'pdf' },
  ],
  openrouter: [
    { id: 'meta-llama/llama-3.3-70b-instruct:free', tier: 'free', capability: 'text', isDefault: true },
    { id: 'deepseek/deepseek-r1:free', tier: 'free', capability: 'text' },
    { id: 'qwen/qwen-2.5-72b-instruct:free', tier: 'free', capability: 'text' },
    { id: 'mistralai/mistral-small-3.1-24b-instruct:free', tier: 'free', capability: 'text' },
    { id: 'google/gemini-2.5-pro', tier: 'paid', capability: 'pdf' },
    { id: 'google/gemini-2.5-flash', tier: 'paid', capability: 'pdf' },
    { id: 'anthropic/claude-sonnet-4', tier: 'paid', capability: 'pdf' },
    { id: 'openai/gpt-4o', tier: 'paid', capability: 'pdf' },
    { id: 'openai/gpt-4.1', tier: 'paid', capability: 'pdf' },
  ],
  groq: [
    { id: 'llama-3.3-70b-versatile', tier: 'free', capability: 'text', isDefault: true },
    { id: 'llama-3.1-8b-instant', tier: 'free', capability: 'text' },
    { id: 'qwen-qwq-32b', tier: 'free', capability: 'text' },
    { id: 'gemma2-9b-it', tier: 'free', capability: 'text' },
  ],
  openai: [
    { id: 'gpt-4.1-mini', tier: 'paid', capability: 'pdf', isDefault: true },
    { id: 'gpt-4.1', tier: 'paid', capability: 'pdf' },
    { id: 'gpt-4o-mini', tier: 'paid', capability: 'pdf' },
    { id: 'gpt-4o', tier: 'paid', capability: 'pdf' },
    { id: 'o4-mini', tier: 'paid', capability: 'pdf' },
  ],
  ollama: [],
};

const cleanBaseUrl = (url, fallback) => String(url || fallback).trim().replace(/\/+$/, '');
const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const snippet = (s, n = 300) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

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
    return /^(google\/gemini-|anthropic\/claude-|openai\/gpt-4o|openai\/gpt-4\.1)/.test(m);
  }
  return false;
}

function isReasoningModel(model) {
  return /deepseek-r1|qwq|\bo1\b|\bo3\b|\bo4\b/i.test(String(model || ''));
}

function shouldDisableGeminiThinking(model) {
  const m = String(model || '').toLowerCase();
  return /gemini-(?:2\.5|3)[.-].*flash/.test(m) || /flash-lite/.test(m);
}

/** Combine an optional user AbortSignal with a hard request timeout so calls can never hang. */
function makeSignal(userSignal, timeoutMs = 120000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs);
  const onUserAbort = () => ctrl.abort(userSignal.reason || new Error('Cancelled'));
  if (userSignal) {
    if (userSignal.aborted) {
      clearTimeout(timer);
      ctrl.abort(userSignal.reason || new Error('Cancelled'));
    } else {
      userSignal.addEventListener('abort', onUserAbort, { once: true });
    }
  }
  return {
    signal: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (userSignal) userSignal.removeEventListener('abort', onUserAbort);
    },
  };
}

/**
 * Robust JSON extractor: strips <think> blocks and markdown code fences,
 * then parses either the full string or the outermost {...} / [...] block.
 */
function parseJson(rawText, httpStatus = 200) {
  let s = String(rawText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();

  // Strip fenced ```json ... ``` blocks (even if there is prose before/after the fence)
  const fenceMatch = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    s = fenceMatch[1].trim();
  } else {
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  try {
    return JSON.parse(s);
  } catch {
    // Extract outermost {...} or [...] whichever starts first
    const objA = s.indexOf('{');
    const objB = s.lastIndexOf('}');
    const arrA = s.indexOf('[');
    const arrB = s.lastIndexOf(']');

    const candidates = [];
    if (objA >= 0 && objB > objA) candidates.push({ start: objA, slice: s.slice(objA, objB + 1) });
    if (arrA >= 0 && arrB > arrA) candidates.push({ start: arrA, slice: s.slice(arrA, arrB + 1) });
    candidates.sort((a, b) => a.start - b.start);

    for (const c of candidates) {
      try {
        return JSON.parse(c.slice);
      } catch {
        // try next
      }
    }

    const preview = snippet(rawText, 300);
    console.error(`[ai] JSON parse failed (HTTP ${httpStatus}). Raw preview:`, preview);
    throw new Error(`Invalid AI JSON (HTTP ${httpStatus}): ${preview || '<empty>'}`);
  }
}

// ---------------------------------------------------------------------------
// Core LLM callers per provider (with Gemini thinking filter + abort support)
// ---------------------------------------------------------------------------

async function callGemini(ai, system, userParts, { maxOutputTokens = 65536, temperature = 0.1, signal, disableThinking } = {}) {
  const model = str(ai.model) || DEFAULT_MODELS.gemini;
  if (!ai.apiKey) throw new Error('Missing Gemini API key');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const wantNoThink = disableThinking !== undefined ? disableThinking : shouldDisableGeminiThinking(model);

  const runOnce = async (useThinkingBudgetZero) => {
    const generationConfig = {
      temperature,
      responseMimeType: 'application/json',
      maxOutputTokens,
    };
    if (useThinkingBudgetZero) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const { signal: reqSignal, cleanup } = makeSignal(signal, 150000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.apiKey },
        signal: reqSignal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: userParts }],
          generationConfig,
        }),
      });
      const rawBody = await res.text();
      let json = {};
      try {
        json = JSON.parse(rawBody);
      } catch {
        console.error(`[ai:gemini] Non-JSON HTTP ${res.status}:`, snippet(rawBody, 300));
        throw new Error(`Gemini HTTP ${res.status}: ${snippet(rawBody, 200)}`);
      }
      if (!res.ok) {
        const msg = json?.error?.message || `Gemini HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        throw err;
      }

      const candidate = json?.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      // CRITICAL: Filter out Gemini 2.5+ thinking blocks (part.thought === true) before reading JSON!
      const answerParts = parts.filter((p) => p && p.thought !== true && typeof p.text === 'string');
      let text = answerParts.map((p) => p.text).join('').trim();
      // Last-resort fallback only if every part was marked thought (shouldn't happen)
      if (!text && parts.length) {
        text = parts
          .filter((p) => typeof p?.text === 'string')
          .map((p) => p.text)
          .join('')
          .trim();
      }
      if (!text) {
        const reason = candidate?.finishReason || json?.promptFeedback?.blockReason || 'empty';
        console.error(`[ai:gemini] Empty response (HTTP ${res.status}, finishReason=${reason}):`, snippet(rawBody, 300));
        throw new Error(`Empty Gemini response (HTTP ${res.status}, reason: ${reason})`);
      }
      return { text, status: res.status };
    } finally {
      cleanup();
    }
  };

  try {
    return await runOnce(wantNoThink);
  } catch (err) {
    // Some preview/older models reject thinkingConfig -> retry cleanly without it
    if (wantNoThink && err.status === 400 && /thinking|budget|unknown name/i.test(err.message)) {
      return await runOnce(false);
    }
    throw err;
  }
}

async function callOpenAICompat(ai, provider, system, userContent, { maxTokens = 16384, temperature = 0.1, signal } = {}) {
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
    // OpenAI o4-mini / o3 / o1 reject temperature !== 1 and max_tokens (use max_completion_tokens)
    if (provider === 'openai' && /^o[134]/i.test(model)) {
      delete body.temperature;
      delete body.max_tokens;
      body.max_completion_tokens = maxTokens;
    }

    const { signal: reqSignal, cleanup } = makeSignal(signal, 150000);
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal: reqSignal,
        body: JSON.stringify(body),
      });
      const rawBody = await res.text();
      let json = {};
      try {
        json = JSON.parse(rawBody);
      } catch {
        console.error(`[ai:${provider}] Non-JSON HTTP ${res.status}:`, snippet(rawBody, 300));
        throw new Error(`${provider} HTTP ${res.status}: ${snippet(rawBody, 200)}`);
      }
      if (!res.ok) {
        const err = new Error(json?.error?.message || `${provider} HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      const text = json?.choices?.[0]?.message?.content;
      if (!text) {
        console.error(`[ai:${provider}] Empty response (HTTP ${res.status}):`, snippet(rawBody, 300));
        throw new Error(`Empty response from ${provider} (HTTP ${res.status})`);
      }
      return { text, status: res.status };
    } finally {
      cleanup();
    }
  };

  const tryJsonMode = !isReasoningModel(model);
  try {
    return await doPost(tryJsonMode);
  } catch (err) {
    if (tryJsonMode && err.status === 400 && /response_format|json_object|json mode/i.test(err.message)) {
      return await doPost(false);
    }
    throw err;
  }
}

async function callOllama(ai, system, userText, { temperature = 0.1, signal } = {}) {
  const baseUrl = cleanBaseUrl(ai.baseUrl, 'http://localhost:11434');
  let model = str(ai.model);
  if (!model) {
    const list = await fetchOllamaModels(baseUrl);
    if (!list.length) throw new Error('No Ollama models found. Pull a model first (e.g. ollama pull llama3.2).');
    model = list[0].id;
  }
  const { signal: reqSignal, cleanup } = makeSignal(signal, 180000);
  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: reqSignal,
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
    const rawBody = await res.text();
    let json = {};
    try {
      json = JSON.parse(rawBody);
    } catch {
      throw new Error(`Ollama HTTP ${res.status}: ${snippet(rawBody, 200)}`);
    }
    if (!res.ok) throw new Error(json?.error || `Ollama HTTP ${res.status}`);
    const text = json?.message?.content;
    if (!text) throw new Error(`Empty response from Ollama (HTTP ${res.status})`);
    return { text, status: res.status };
  } finally {
    cleanup();
  }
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
  const { signal, cleanup } = makeSignal(null, 8000);
  try {
    const res = await fetch(url, { signal });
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
  } finally {
    cleanup();
  }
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

  for (const c of curated) push({ ...c });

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
        const isPaid = /pro|gemini-3|ultra/i.test(id);
        return {
          id,
          tier: isPaid ? 'paid' : 'free',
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
  await callLLM(ai, 'Reply with the JSON object {"ok": true}.', 'ping', {
    maxOutputTokens: 64,
    maxTokens: 64,
    disableThinking: true,
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Flexible Response Normalization (accepts booklets / tests / questions / root array)
// ---------------------------------------------------------------------------

function normalizeOptions(rawOpts, hasImageFlag) {
  let list = [];
  if (Array.isArray(rawOpts)) {
    list = rawOpts.slice(0, 5).map((o, idx) => ({
      key: LETTERS[idx],
      text: str(typeof o === 'string' ? o : o?.text ?? o?.label ?? o?.value),
      explanation: str(typeof o === 'object' ? o?.explanation : ''),
    }));
  } else if (rawOpts && typeof rawOpts === 'object') {
    for (const k of LETTERS) {
      if (rawOpts[k] !== undefined || rawOpts[k.toLowerCase()] !== undefined) {
        const val = rawOpts[k] ?? rawOpts[k.toLowerCase()];
        list.push({
          key: k,
          text: str(typeof val === 'string' ? val : val?.text),
          explanation: str(typeof val === 'object' ? val?.explanation : ''),
        });
      }
    }
  }
  list = list.filter((o) => o.text || hasImageFlag);
  list.forEach((o, idx) => (o.key = LETTERS[idx]));
  return list;
}

function resolveCorrectLetter(q, options) {
  // Accept correctIndex (0..4), correct / correctAnswer / answer ("A".."E")
  if (typeof q.correctIndex === 'number' && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < options.length) {
    return options[q.correctIndex].key;
  }
  const raw = str(q.correct ?? q.correctAnswer ?? q.answer ?? q.correct_answer).toUpperCase();
  if (/^[0-4]$/.test(raw) && Number(raw) < options.length) {
    return options[Number(raw)].key;
  }
  const letter = raw.replace(/[^A-E]/g, '').slice(0, 1) || null;
  if (letter && options.some((o) => o.key === letter)) return letter;
  return null;
}

function normalizeQuestion(q, i) {
  const hasImageFlag = !!q.hasImage || !!q.has_image;
  const stem = formatQuestionStem(str(q.text ?? q.question ?? q.stem));
  const rawOptions = normalizeOptions(q.options ?? q.choices, hasImageFlag);
  const cancelled =
    !!q.isCancelled ||
    !!q.is_cancelled ||
    CANCELLED_Q_RE.test(stem) ||
    rawOptions.some((o) => CANCELLED_Q_RE.test(o.text));

  if (cancelled) {
    const isTr = /[çğıöşüÇĞİÖŞÜ]|iptal|soru/i.test(stem + ' ' + rawOptions.map((o) => o.text).join(' '));
    return {
      number: Number(q.number ?? q.num ?? q.id) || i + 1,
      text: stem || (isTr ? 'Bu soru iptal edilmiştir.' : 'This question was cancelled.'),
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
      hint: str(q.hint),
      explanation: str(q.explanation),
      correctInferred: false,
      isCancelled: true,
      hasImage: false,
      possibleOcrError: false,
    };
  }

  const options = rawOptions;
  const correct = resolveCorrectLetter(q, options);
  const hasImage = hasImageFlag || options.some((o) => !o.text);
  const possibleOcrError = isGarbledText(stem) || options.some((o) => isGarbledText(o.text));

  return {
    number: Number(q.number ?? q.num ?? q.id) || i + 1,
    text: stem,
    options,
    correct,
    hint: str(q.hint),
    explanation: str(q.explanation),
    correctInferred: !!q.correctInferred,
    isCancelled: false,
    hasImage,
    possibleOcrError,
  };
}

function normalizeBookletsResponse(out, fallbackTitle, rawPreview = '', httpStatus = 200) {
  let title = fallbackTitle || 'Test';
  let rawBooklets = [];

  if (Array.isArray(out)) {
    // Root array: either array of booklets OR array of questions directly
    if (out.length && Array.isArray(out[0]?.questions)) {
      rawBooklets = out;
    } else {
      rawBooklets = [{ label: '', questions: out }];
    }
  } else if (out && typeof out === 'object') {
    title = str(out.title ?? out.examTitle ?? out.name) || title;
    const container = out.booklets || out.tests || out.groups || out.exams || out.sections;
    if (Array.isArray(container) && container.length) {
      rawBooklets = container;
    } else if (Array.isArray(out.questions)) {
      rawBooklets = [{ label: str(out.label ?? out.booklet), code: out.code, questions: out.questions }];
    } else if (Array.isArray(out.items)) {
      rawBooklets = [{ label: str(out.label), questions: out.items }];
    }
  }

  const booklets = rawBooklets
    .map((b, idx) => {
      const qArr = Array.isArray(b?.questions) ? b.questions : Array.isArray(b?.items) ? b.items : [];
      const questions = qArr
        .map((q, i) => normalizeQuestion(q, i))
        .filter((q) => q.text && (q.isCancelled ? q.options.length >= 1 : q.options.length >= 2))
        .sort((a, b2) => a.number - b2.number);
      const hasImageCount = questions.filter((q) => q.hasImage).length;
      const missingKeyCount = questions.filter((q) => !q.correct).length;
      const ocrCount = questions.filter((q) => q.possibleOcrError).length;
      const warnings = [];
      if (missingKeyCount) warnings.push({ code: 'missing_correct', n: missingKeyCount });
      if (hasImageCount) warnings.push({ code: 'has_images', n: hasImageCount });
      if (ocrCount) warnings.push({ code: 'ocr_error', n: ocrCount });
      return {
        label: str(b?.label ?? b?.name ?? b?.booklet) || `Group ${idx + 1}`,
        code: str(b?.code).toUpperCase().slice(0, 1) || null,
        questions,
        warnings,
        hasKey: questions.some((q) => !!q.correct),
      };
    })
    .filter((b) => b.questions.length > 0);

  if (!booklets.length && rawPreview) {
    console.error(`[ai] Parsed JSON contained 0 questions (HTTP ${httpStatus}). Raw preview:`, rawPreview);
  }

  return {
    title,
    booklets,
    questions: booklets[0]?.questions || [],
    warnings: booklets[0]?.warnings || [],
    hasKey: booklets[0]?.hasKey || false,
  };
}

// ---------------------------------------------------------------------------
// Phase 1: Fast Extraction Prompts (No hints/explanations -> fast & never truncates)
// ---------------------------------------------------------------------------

const PHASE1_MULTIMODAL_SYSTEM = `You are a fast, exact exam digitizer. Extract multiple-choice questions from the attached PDF into strict JSON.

RULES:
1. Two-column layouts: Read the LEFT column completely top-to-bottom BEFORE the RIGHT column. Ignore diagonal watermarks, headers, footers, copyright text, and page numbers.
2. Original language & emphasis: Keep the EXACT language of the PDF (e.g., Turkish or English). Fix visual font encoding accurately (ç, ğ, ı, İ, ö, ş, ü). Preserve underlined words using <u>...</u> tags (e.g., "<u>değildir</u>", "<u>yer almaz</u>", "<u>sırasıyla</u>") and critical bold emphasis words with <b>...</b> where appropriate. Do NOT use any other HTML tags.
3. Multi-line itemized stems: Preserve newline breaks ("\\n") between numbered/Roman items ("I. ...\\nII. ...\\nIII. ...\\nIV. ...") and put "\\n\\n" before the final question sentence.
4. Answer keys: Read horizontal two-row tables ("1 2 3 ... 20" above "A B A D ...") AND classic keys ("1-A", "1. A"). Match each question to its exact answer key letter ("correct": "A"-"E", or null if no answer key exists).
5. Multiple booklets: If the PDF has multiple booklets (e.g., "A Grubu" + A key, then "B Grubu" + B key), put each booklet in its own entry inside "booklets" with its label ("A Grubu", "B Grubu").
6. Visual/icon questions: If a question stem or options contain icons/images, set "hasImage": true and describe any icon options concisely.
7. Cancelled questions: If a question says "Bu soru iptal edilmiştir" / "This question was cancelled", set "isCancelled": true, "correct": "A", and provide a single option explaining it was cancelled.
8. Speed: Do NOT generate hints or explanations in this step—only extract questions, options, correct answers, isCancelled, and hasImage.

Return ONLY valid JSON:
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
          "options": [{"key": "A", "text": "string"}],
          "correct": "A",
          "hasImage": false
        }
      ]
    }
  ]
}`;

const PHASE1_TEXT_SYSTEM = `You are a fast, exact exam digitizer. Convert the cleaned exam text into strict JSON.

RULES:
1. Keep the EXACT original language (e.g., Turkish or English). Fix obvious encoding typos if any. Preserve any existing <u>...</u> or <b>...</b> emphasis tags cleanly.
2. Preserve "\\n" between itemized lines ("I. ...\\nII. ...\\nIII. ...") and "\\n\\n" before the final question sentence.
3. Use the provided ANSWER KEY for "correct" ("A"-"E"). If no key exists, infer the best answer and set "correctInferred": true.
4. Keep separate booklets in separate entries under "booklets".
5. Set "hasImage": true if any option is empty or references an image/icon.
6. Do NOT generate hints or explanations in this step.

Return ONLY valid JSON:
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
          "options": [{"key": "A", "text": "string"}],
          "correct": "A",
          "hasImage": false
        }
      ]
    }
  ]
}`;

const PHASE1_USER_PROMPT =
  'Extract all multiple-choice questions, options A–E, exact answer key letters, and hasImage flags from this PDF into the JSON schema. Do not include hints or explanations.';

/**
 * Slices a PDF buffer into page ranges [startIdx, endIdx) using MuPDF PDFDocument.
 * Used when a multi-booklet PDF is large (> 6 pages) so each booklet is extracted cleanly without truncation.
 */
async function slicePdfPages(buffer, ranges) {
  const mupdf = await loadMupdf();
  const src = mupdf.Document.openDocument(buffer, 'application/pdf').asPDF();
  const outBuffers = [];
  try {
    for (const [start, end] of ranges) {
      const dst = new mupdf.PDFDocument();
      try {
        for (let p = start; p < end; p++) {
          dst.graftPage(-1, src, p);
        }
        const saved = dst.saveToBuffer('compress');
        outBuffers.push(Buffer.from(saved.asUint8Array()));
      } finally {
        dst.destroy();
      }
    }
  } finally {
    src.destroy();
  }
  return outBuffers;
}

/**
 * Detects logical page-range chunks for multi-booklet PDFs (e.g. Pages 0..3 = Booklet A, Pages 4..7 = Booklet B).
 * Returns null if the PDF fits comfortably in a single request.
 */
async function detectBookletPageRanges(buffer) {
  try {
    const mupdf = await loadMupdf();
    const doc = mupdf.Document.openDocument(buffer, 'application/pdf');
    const total = doc.countPages();
    if (total <= 5) {
      doc.destroy();
      return null;
    }
    const ranges = [];
    let start = 0;
    for (let p = 0; p < total; p++) {
      const page = doc.loadPage(p);
      const st = page.toStructuredText('');
      const txt = st.asText();
      st.destroy();
      page.destroy();
      const isKeyPage = /(?:cevap\s*anahtar[ıi]|answer\s*key)/i.test(txt) && txt.length < 2200;
      if (isKeyPage && p >= start && p < total - 1) {
        ranges.push([start, p + 1]);
        start = p + 1;
      }
    }
    doc.destroy();
    if (start < total) ranges.push([start, total]);
    if (ranges.length >= 2) return ranges;

    // Even without answer-key split, slice very long PDFs (> 10 pages) into 6-page chunks
    if (total > 10) {
      const chunks = [];
      for (let p = 0; p < total; p += 6) chunks.push([p, Math.min(total, p + 6)]);
      return chunks;
    }
    return null;
  } catch {
    return null;
  }
}

async function runMultimodalPhase1Single(ai, provider, buffer, fileName, renderPagesToPng, signal) {
  let result;
  if (provider === 'gemini') {
    result = await callGemini(
      ai,
      PHASE1_MULTIMODAL_SYSTEM,
      [
        { inlineData: { mimeType: 'application/pdf', data: buffer.toString('base64') } },
        { text: PHASE1_USER_PROMPT },
      ],
      { maxOutputTokens: 65536, temperature: 0.1, signal }
    );
  } else {
    try {
      result = await callOpenAICompat(
        ai,
        provider,
        PHASE1_MULTIMODAL_SYSTEM,
        [
          {
            type: 'file',
            file: {
              filename: fileName || 'exam.pdf',
              file_data: `data:application/pdf;base64,${buffer.toString('base64')}`,
            },
          },
          { type: 'text', text: PHASE1_USER_PROMPT },
        ],
        { maxTokens: 16384, temperature: 0.1, signal }
      );
    } catch (err) {
      if (typeof renderPagesToPng === 'function' && err.status && err.status >= 400 && err.status < 500) {
        const pngs = await renderPagesToPng(buffer);
        if (pngs?.length) {
          result = await callOpenAICompat(
            ai,
            provider,
            PHASE1_MULTIMODAL_SYSTEM,
            [
              { type: 'text', text: PHASE1_USER_PROMPT },
              ...pngs.map((url) => ({ type: 'image_url', image_url: { url, detail: 'high' } })),
            ],
            { maxTokens: 16384, temperature: 0.1, signal }
          );
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
  }
  const parsedJson = parseJson(result.text, result.status);
  return { parsedJson, rawPreview: snippet(result.text, 300), status: result.status };
}

async function parsePdfMultimodalPhase1(ai, provider, buffer, fileName, renderPagesToPng, { signal, onProgress } = {}) {
  const fallbackTitle = String(fileName || 'Test').replace(/\.pdf$/i, '');
  const ranges = await detectBookletPageRanges(buffer);

  if (ranges && ranges.length >= 2) {
    const subBuffers = await slicePdfPages(buffer, ranges);
    const allBooklets = [];
    let title = fallbackTitle;

    for (let i = 0; i < subBuffers.length; i++) {
      if (signal?.aborted) throw new Error('Cancelled');
      onProgress?.({ stage: 'ai_extract', current: i + 1, total: subBuffers.length });
      const { parsedJson, rawPreview, status } = await runMultimodalPhase1Single(
        ai,
        provider,
        subBuffers[i],
        `${fallbackTitle}-part${i + 1}.pdf`,
        renderPagesToPng,
        signal
      );
      const norm = normalizeBookletsResponse(parsedJson, fallbackTitle, rawPreview, status);
      if (i === 0 && norm.title) title = norm.title;
      for (const bk of norm.booklets) allBooklets.push(bk);
    }

    if (!allBooklets.length) {
      throw new Error('AI extracted 0 questions across PDF booklets');
    }
    return {
      title,
      booklets: allBooklets,
      questions: allBooklets[0].questions,
      warnings: allBooklets[0].warnings,
      hasKey: allBooklets[0].hasKey,
    };
  }

  onProgress?.({ stage: 'ai_extract', current: 1, total: 1 });
  const { parsedJson, rawPreview, status } = await runMultimodalPhase1Single(
    ai,
    provider,
    buffer,
    fileName,
    renderPagesToPng,
    signal
  );
  const norm = normalizeBookletsResponse(parsedJson, fallbackTitle, rawPreview, status);
  if (!norm.booklets.length) {
    throw new Error(`AI returned 0 questions (HTTP ${status}): ${rawPreview}`);
  }
  return norm;
}

async function parseCleanTextPhase1(ai, cleanText, localResult, fallbackTitle, { signal, onProgress } = {}) {
  const localBooklets = localResult?.booklets || [];
  if (localBooklets.length && localBooklets.some((b) => b.questions.length > 0)) {
    // Local MuPDF parser already extracted questions + keys cleanly; let text-only AI clean/verify per booklet
    const outBooklets = [];
    for (let bi = 0; bi < localBooklets.length; bi++) {
      const bk = localBooklets[bi];
      if (!bk.questions.length) continue;
      if (signal?.aborted) throw new Error('Cancelled');
      onProgress?.({ stage: 'ai_extract', current: bi + 1, total: localBooklets.length });

      const BATCH = 10;
      const mergedQuestions = [];
      for (let i = 0; i < bk.questions.length; i += BATCH) {
        if (signal?.aborted) throw new Error('Cancelled');
        const slice = bk.questions.slice(i, i + BATCH).map((q) => ({
          number: q.number,
          text: q.text,
          options: q.options.map((o) => ({ key: o.key, text: o.text })),
          correct: q.correct || null,
          hasImage: !!q.hasImage,
        }));
        const userMsg = `Booklet: ${bk.label || 'Default'}\nClean & structure these questions:\n${JSON.stringify(slice)}`;
        const { text, status } = await callLLM(ai, PHASE1_TEXT_SYSTEM, userMsg, { maxTokens: 8192, temperature: 0.1, signal });
        const parsed = normalizeBookletsResponse(parseJson(text, status), fallbackTitle, snippet(text, 300), status);
        const batchQs = parsed.booklets[0]?.questions || [];
        const byNum = new Map(slice.map((s) => [s.number, s]));
        for (const q of batchQs) {
          const orig = byNum.get(q.number);
          if (orig?.correct && !q.correct) q.correct = orig.correct;
          if (orig?.hasImage) q.hasImage = true;
          mergedQuestions.push(q);
        }
      }

      if (mergedQuestions.length) {
        const hasImageCount = mergedQuestions.filter((q) => q.hasImage).length;
        const missingKeyCount = mergedQuestions.filter((q) => !q.correct).length;
        const ocrCount = mergedQuestions.filter((q) => q.possibleOcrError).length;
        const warnings = [];
        if (missingKeyCount) warnings.push({ code: 'missing_correct', n: missingKeyCount });
        if (hasImageCount) warnings.push({ code: 'has_images', n: hasImageCount });
        if (ocrCount) warnings.push({ code: 'ocr_error', n: ocrCount });
        outBooklets.push({
          label: bk.label || `Group ${bi + 1}`,
          code: bk.code || null,
          questions: mergedQuestions.sort((a, b) => a.number - b.number),
          warnings,
          hasKey: mergedQuestions.some((q) => !!q.correct),
        });
      }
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

  onProgress?.({ stage: 'ai_extract', current: 1, total: 1 });
  const textSlice = String(cleanText || '').slice(0, 28000);
  const { text, status } = await callLLM(ai, PHASE1_TEXT_SYSTEM, `EXAM TEXT:\n${textSlice}`, {
    maxTokens: 8192,
    temperature: 0.1,
    signal,
  });
  const norm = normalizeBookletsResponse(parseJson(text, status), fallbackTitle, snippet(text, 300), status);
  if (!norm.booklets.length) {
    throw new Error(`AI returned 0 questions (HTTP ${status}): ${snippet(text, 300)}`);
  }
  return norm;
}

// ---------------------------------------------------------------------------
// Phase 2: Parallel Hints & Per-Option Explanations (5 questions/chunk, live progress)
// ---------------------------------------------------------------------------

const ENRICH_SYSTEM = `You help students study multiple-choice questions.
Write ALL text in the EXACT SAME language as each question (do not translate).
Return ONLY valid JSON:
{"items": [{"id": "string", "correct": "A", "hint": "string", "explanation": "string", "options": {"A": "string", "B": "string"}}]}
- "hint": one short guiding clue (max 18 words) that nudges thinking WITHOUT revealing or naming the answer.
- "explanation": 1-2 concise sentences explaining why the correct answer is right.
- "options": for EACH option key, ONE short sentence saying why that option is right or wrong.
- "correct": only fill when input "correct" is null; otherwise echo the given letter.`;

async function enrichQuestions(ai, questions, { onProgress, signal } = {}) {
  const BATCH = 5;
  const CONCURRENCY = normalizeProvider(ai) === 'ollama' ? 1 : 3;
  const chunks = [];
  for (let i = 0; i < questions.length; i += BATCH) {
    chunks.push(questions.slice(i, i + BATCH));
  }

  const total = questions.length;
  let completed = 0;
  onProgress?.({ stage: 'enriching', done: 0, total });

  const results = [];
  let cursor = 0;

  const worker = async () => {
    while (cursor < chunks.length) {
      if (signal?.aborted) throw new Error('Cancelled');
      const idx = cursor++;
      const chunk = chunks[idx];
      const payload = chunk.map((q) => ({
        id: String(q.id ?? q.number),
        text: q.text,
        options: q.options.map((o) => ({ key: o.key, text: o.text })),
        correct: q.correct || null,
      }));
      const { text, status } = await callLLM(ai, ENRICH_SYSTEM, JSON.stringify(payload), {
        maxOutputTokens: 8192,
        maxTokens: 6144,
        temperature: 0.15,
        signal,
      });
      const out = parseJson(text, status);
      const list = Array.isArray(out) ? out : Array.isArray(out?.items) ? out.items : Array.isArray(out?.questions) ? out.questions : [];
      for (const it of list) {
        results.push({
          id: String(it.id ?? it.number),
          correct: str(it.correct).toUpperCase().replace(/[^A-E]/g, '').slice(0, 1) || null,
          hint: str(it.hint),
          explanation: str(it.explanation),
          options: it.options && typeof it.options === 'object' ? it.options : {},
        });
      }
      completed = Math.min(total, completed + chunk.length);
      onProgress?.({ stage: 'enriching', done: completed, total });
    }
  };

  const workers = Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Full 2-Phase Smart AI PDF Entry Point:
 *  - Phase 1: Fast extraction of booklets/questions/options/keys (multimodal for PDF-capable models, clean MuPDF text for text-only).
 *  - Phase 2 (optional via includeEnrich): Parallel 5-question hint & explanation generation on the primary booklet.
 */
async function parsePdfWithAI(ai, { buffer, fileName, extractLocal, renderPagesToPng, signal, onProgress, includeEnrich = false }) {
  const provider = normalizeProvider(ai);
  const model = str(ai.model) || DEFAULT_MODELS[provider];
  const fallbackTitle = String(fileName || 'Test').replace(/\.pdf$/i, '');

  let res;
  if (isPdfCapableModel(provider, model)) {
    res = await parsePdfMultimodalPhase1(ai, provider, buffer, fileName, renderPagesToPng, { signal, onProgress });
  } else {
    const { cleanText, localResult } = await extractLocal();
    if (!cleanText || cleanText.replace(/\s/g, '').length < 20) {
      throw new Error('No readable text found in PDF for text-only model. Switch to Google Gemini for scanned/image PDFs.');
    }
    res = await parseCleanTextPhase1(ai, cleanText, localResult, fallbackTitle, { signal, onProgress });
  }

  if (includeEnrich && res.booklets.length && !signal?.aborted) {
    // Enrich booklet 0 (the default selected booklet) quickly in parallel 5-question chunks
    const firstQs = res.booklets[0].questions;
    try {
      const enriched = await enrichQuestions(
        ai,
        firstQs.map((q) => ({ ...q, id: String(q.number) })),
        { signal, onProgress }
      );
      const byId = new Map(enriched.map((it) => [it.id, it]));
      for (const q of firstQs) {
        const it = byId.get(String(q.number));
        if (!it) continue;
        if (!q.hint && it.hint) q.hint = it.hint;
        if (!q.explanation && it.explanation) q.explanation = it.explanation;
        if (!q.correct && it.correct && q.options.some((o) => o.key === it.correct)) q.correct = it.correct;
        for (const o of q.options) {
          if (!o.explanation && it.options?.[o.key]) o.explanation = String(it.options[o.key]);
        }
      }
    } catch (err) {
      // Phase 1 questions are still 100% usable even if Phase 2 enrichment hits a rate limit
      console.warn('[ai] Phase 2 enrichment partial/skipped:', err.message || err);
    }
  }

  return res;
}

const REPAIR_SYSTEM = `You repair specific broken multiple-choice exam questions from the attached PDF pages or text.
Extract ONLY the requested question numbers accurately in the EXACT original language (e.g. Turkish/English).
- Recover missing option A) or options near bottom margins.
- Separate options A–E cleanly from the question stem.
- Normalize bullet symbols to "• " on separate lines and preserve I./II./III. line breaks.
- Preserve underlined words using <u>...</u> tags (e.g., "<u>değildir</u>") and critical bold emphasis with <b>...</b>; use NO other HTML tags.
- Never split mid-sentence before lowercase "aşağıdakilerden hangisidir?".
- If an option or stem relies on an icon/image, set "hasImage": true.
Return ONLY valid JSON:
{"questions": [{"number": 11, "text": "string", "options": [{"key": "A", "text": "string"}], "correct": null, "hasImage": false}]}`;

/**
 * Pass 2 Targeted Smart AI Repair:
 * Sends ONLY the affected PDF page(s) (or broken text blocks for text-only providers)
 * to repair specific flagged questions rapidly with near-100% accuracy.
 */
async function repairBrokenQuestionsWithAI(ai, { buffer, broken, rawPages = [], renderPagesToPng, signal } = {}) {
  if (!Array.isArray(broken) || !broken.length) return {};
  const provider = normalizeProvider(ai);
  const model = str(ai.model) || DEFAULT_MODELS[provider];
  const pdfCapable = isPdfCapableModel(provider, model);
  const repaired = {};

  const wantedNums = [...new Set(broken.map((b) => b.question.number))];
  const pageIndices = new Set();
  for (const b of broken) {
    for (const pn of b.question._sourcePages || []) {
      if (pn >= 1) pageIndices.add(pn - 1);
    }
  }
  const sortedPages = [...pageIndices].sort((a, b) => a - b);

  if (pdfCapable && buffer && sortedPages.length > 0) {
    // Process affected pages in compact chunks of up to 4 pages
    const mupdf = await loadMupdf();
    const src = mupdf.Document.openDocument(buffer, 'application/pdf').asPDF();
    const totalPages = src.countPages();
    try {
      for (let i = 0; i < sortedPages.length; i += 4) {
        if (signal?.aborted) throw new Error('Cancelled');
        const chunkPages = sortedPages.slice(i, i + 4).filter((p) => p >= 0 && p < totalPages);
        if (!chunkPages.length) continue;
        const dst = new mupdf.PDFDocument();
        let miniBuf;
        try {
          for (const p of chunkPages) dst.graftPage(-1, src, p);
          miniBuf = Buffer.from(dst.saveToBuffer('compress').asUint8Array());
        } finally {
          dst.destroy();
        }

        const chunkPageNums = new Set(chunkPages.map((p) => p + 1));
        const chunkNums = broken
          .filter((b) => (b.question._sourcePages || []).some((pn) => chunkPageNums.has(pn)))
          .map((b) => b.question.number);
        const targetNums = chunkNums.length ? [...new Set(chunkNums)] : wantedNums;

        const prompt = `Repair ONLY these question numbers from the attached PDF pages: ${targetNums.join(', ')}. Return strict JSON with their complete stem and options A–E.`;
        let res;
        if (provider === 'gemini') {
          res = await callGemini(
            ai,
            REPAIR_SYSTEM,
            [
              { inlineData: { mimeType: 'application/pdf', data: miniBuf.toString('base64') } },
              { text: prompt },
            ],
            { maxOutputTokens: 16384, temperature: 0.1, signal }
          );
        } else {
          try {
            res = await callOpenAICompat(
              ai,
              provider,
              REPAIR_SYSTEM,
              [
                {
                  type: 'file',
                  file: { filename: 'repair.pdf', file_data: `data:application/pdf;base64,${miniBuf.toString('base64')}` },
                },
                { type: 'text', text: prompt },
              ],
              { maxTokens: 8192, temperature: 0.1, signal }
            );
          } catch (err) {
            if (typeof renderPagesToPng === 'function' && err.status >= 400 && err.status < 500) {
              const pngs = await renderPagesToPng(miniBuf);
              res = await callOpenAICompat(
                ai,
                provider,
                REPAIR_SYSTEM,
                [{ type: 'text', text: prompt }, ...pngs.map((url) => ({ type: 'image_url', image_url: { url, detail: 'high' } }))],
                { maxTokens: 8192, temperature: 0.1, signal }
              );
            } else {
              throw err;
            }
          }
        }
        const parsed = normalizeBookletsResponse(parseJson(res.text, res.status), 'Repair');
        for (const q of parsed.questions) {
          repaired[q.number] = q;
        }
      }
    } finally {
      src.destroy();
    }
    return repaired;
  }

  // Text-only provider targeted repair
  const payload = broken.slice(0, 12).map((b) => ({
    number: b.question.number,
    issues: b.issues,
    rawBlock: b.question._rawBlock || b.question.text,
    currentOptions: b.question.options,
  }));
  const { text, status } = await callLLM(
    ai,
    REPAIR_SYSTEM,
    `Repair these broken questions cleanly into complete stems and options A–E:\n${JSON.stringify(payload)}`,
    { maxTokens: 8192, temperature: 0.1, signal }
  );
  const parsed = normalizeBookletsResponse(parseJson(text, status), 'Repair');
  for (const q of parsed.questions) {
    repaired[q.number] = q;
  }
  return repaired;
}

module.exports = {
  parsePdfWithAI,
  enrichQuestions,
  repairBrokenQuestionsWithAI,
  callLLM,
  listProviderModels,
  testProviderConnection,
  isPdfCapableModel,
  parseJson,
  normalizeBookletsResponse,
};

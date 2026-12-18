// Curated provider & model metadata (Free + Paid flagships) used across Settings & Smart AI UI.
export const PROVIDERS = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    requiresKey: true,
    hasFreeTier: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPlaceholder: 'AIza…',
    defaultModel: 'gemini-2.5-flash',
    models: [
      // Free tier
      { id: 'gemini-2.5-flash', tier: 'free', capability: 'pdf', isDefault: true },
      { id: 'gemini-2.5-flash-lite', tier: 'free', capability: 'pdf' },
      { id: 'gemini-2.0-flash', tier: 'free', capability: 'pdf' },
      // Paid / Pro & Preview
      { id: 'gemini-2.5-pro', tier: 'paid', capability: 'pdf' },
      { id: 'gemini-3-flash-preview', tier: 'paid', capability: 'pdf' },
      { id: 'gemini-3-pro-preview', tier: 'paid', capability: 'pdf' },
      { id: 'gemini-2.0-pro-exp', tier: 'paid', capability: 'pdf' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    requiresKey: true,
    hasFreeTier: true,
    keyUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'sk-or-v1-…',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    models: [
      // Free :free models
      { id: 'meta-llama/llama-3.3-70b-instruct:free', tier: 'free', capability: 'text', isDefault: true },
      { id: 'deepseek/deepseek-r1:free', tier: 'free', capability: 'text' },
      { id: 'qwen/qwen-2.5-72b-instruct:free', tier: 'free', capability: 'text' },
      { id: 'mistralai/mistral-small-3.1-24b-instruct:free', tier: 'free', capability: 'text' },
      // Paid flagships
      { id: 'google/gemini-2.5-pro', tier: 'paid', capability: 'pdf' },
      { id: 'google/gemini-2.5-flash', tier: 'paid', capability: 'pdf' },
      { id: 'anthropic/claude-sonnet-4', tier: 'paid', capability: 'pdf' },
      { id: 'openai/gpt-4o', tier: 'paid', capability: 'pdf' },
      { id: 'openai/gpt-4.1', tier: 'paid', capability: 'pdf' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    requiresKey: true,
    hasFreeTier: true,
    keyUrl: 'https://console.groq.com/keys',
    keyPlaceholder: 'gsk_…',
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      { id: 'llama-3.3-70b-versatile', tier: 'free', capability: 'text', isDefault: true },
      { id: 'llama-3.1-8b-instant', tier: 'free', capability: 'text' },
      { id: 'qwen-qwq-32b', tier: 'free', capability: 'text' },
      { id: 'gemma2-9b-it', tier: 'free', capability: 'text' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    requiresKey: true,
    hasFreeTier: false,
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPlaceholder: 'sk-…',
    defaultModel: 'gpt-4.1-mini',
    models: [
      { id: 'gpt-4.1-mini', tier: 'paid', capability: 'pdf', isDefault: true },
      { id: 'gpt-4.1', tier: 'paid', capability: 'pdf' },
      { id: 'gpt-4o-mini', tier: 'paid', capability: 'pdf' },
      { id: 'gpt-4o', tier: 'paid', capability: 'pdf' },
      { id: 'o4-mini', tier: 'paid', capability: 'pdf' },
    ],
  },
  {
    id: 'ollama',
    nameEn: 'Ollama (Local — No API Key)',
    nameTr: 'Ollama (Yerel — Anahtarsız)',
    requiresKey: false,
    hasFreeTier: true,
    defaultBaseUrl: 'http://localhost:11434',
    defaultModel: '',
    models: [],
  },
];

export function getProviderMeta(id) {
  return PROVIDERS.find((p) => p.id === id) || PROVIDERS[0];
}

export function isFreeTier(tier) {
  return tier === 'free' || tier === 'free_limited' || tier === 'local';
}

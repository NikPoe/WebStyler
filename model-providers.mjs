// Model connection settings for the Claude Code coding backend.
//
// Claude Code is always the coding backend. A connection only chooses which
// model endpoint Claude Code uses. Anthropic-format endpoints are called by
// Claude Code directly. OpenAI-format endpoints go through provider-bridge.mjs.
import { fileURLToPath } from 'node:url';
import { testClaudeCode } from './claude-code.mjs';
import { openAiEndpoint, openAiModelsEndpoint } from './provider-bridge.mjs';

for (const path of ['.env', 'backend/.env']) {
  try { process.loadEnvFile(fileURLToPath(new URL(path, import.meta.url))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

const claudeModels = ['sonnet', 'opus', 'haiku'];
const openAiModels = ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'];
const anthropicModels = ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const modelPattern = /^[A-Za-z0-9][A-Za-z0-9._:\/@-]{0,199}$/;

function checkedBase(value, fallback, label) {
  let url;
  try { url = new URL(String(value || fallback || '').trim()); }
  catch { throw new Error('Enter the full base URL for ' + label + ', for example https://api.example.com/v1.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Enter a plain HTTP or HTTPS base URL. Do not include a user name, password, query or hash.');
  }
  return url.href.replace(/\/+$/, '');
}

// Claude Code adds /v1/messages to the base URL, so an Anthropic-format base
// must not end with /v1.
function anthropicBase(value, fallback, label) {
  return checkedBase(value, fallback, label).replace(/\/v1$/i, '');
}

function ollamaBase(value) {
  const base = checkedBase(value, 'http://127.0.0.1:11434', 'Ollama');
  return /\/v1$/i.test(base) ? base : base + '/v1';
}

const specs = {
  'claude-code': {
    label: 'Claude Code', group: 'Claude Code', mode: 'login', local: true,
    base: '', key: '', model: process.env.CLAUDE_CODE_MODEL || 'sonnet', models: claudeModels,
    requiresBaseUrl: false, requiresKey: false, showKey: false
  },
  openrouter: {
    label: 'OpenRouter', group: 'One key, many models', mode: 'anthropic', credential: 'auth-token',
    base: 'https://openrouter.ai/api', key: process.env.OPENROUTER_API_KEY || '',
    model: process.env.OPENROUTER_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  anthropic: {
    label: 'Anthropic API', group: 'Anthropic format', mode: 'anthropic', credential: 'api-key',
    base: process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com', key: process.env.ANTHROPIC_API_KEY || '',
    model: process.env.ANTHROPIC_MODEL || '', models: anthropicModels,
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  deepseek: {
    label: 'DeepSeek', group: 'Anthropic format', mode: 'anthropic', credential: 'auth-token',
    base: 'https://api.deepseek.com/anthropic', key: process.env.DEEPSEEK_API_KEY || '',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', models: ['deepseek-chat', 'deepseek-reasoner'],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  kimi: {
    label: 'Kimi (Moonshot)', group: 'Anthropic format', mode: 'anthropic', credential: 'auth-token',
    base: 'https://api.moonshot.ai/anthropic', key: process.env.KIMI_API_KEY || process.env.MOONSHOT_API_KEY || '',
    model: process.env.KIMI_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  glm: {
    label: 'Z.ai GLM', group: 'Anthropic format', mode: 'anthropic', credential: 'auth-token',
    base: 'https://api.z.ai/api/anthropic', key: process.env.ZAI_API_KEY || process.env.GLM_API_KEY || '',
    model: process.env.GLM_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  minimax: {
    label: 'MiniMax', group: 'Anthropic format', mode: 'anthropic', credential: 'auth-token',
    base: 'https://api.minimax.io/anthropic', key: process.env.MINIMAX_API_KEY || '',
    model: process.env.MINIMAX_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  openai: {
    label: 'OpenAI', group: 'OpenAI format', mode: 'openai', local: false,
    base: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1', key: process.env.OPENAI_API_KEY || '',
    model: process.env.OPENAI_MODEL || '', models: openAiModels,
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  nvidia: {
    label: 'NVIDIA NIM', group: 'OpenAI format', mode: 'openai', local: false,
    base: process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1',
    key: process.env.NVIDIA_API_KEY || process.env.NIM_API_KEY || '',
    model: process.env.NVIDIA_MODEL || '',
    models: ['nvidia/nemotron-3-ultra-550b-a55b', 'moonshotai/kimi-k3.1-pro',
      'mistralai/mistral-large-4-1t-a52b', 'z-ai/glm-5.3-flash', 'nvidia/nemotron-3.5-lightning-30b-a3b'],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  groq: {
    label: 'Groq', group: 'OpenAI format', mode: 'openai',
    base: 'https://api.groq.com/openai/v1', key: process.env.GROQ_API_KEY || '',
    model: process.env.GROQ_MODEL || '', models: ['llama-3.3-70b-versatile'],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  mistral: {
    label: 'Mistral', group: 'OpenAI format', mode: 'openai',
    base: 'https://api.mistral.ai/v1', key: process.env.MISTRAL_API_KEY || '',
    model: process.env.MISTRAL_MODEL || '', models: ['mistral-large-latest'],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  together: {
    label: 'Together AI', group: 'OpenAI format', mode: 'openai',
    base: 'https://api.together.xyz/v1', key: process.env.TOGETHER_API_KEY || '',
    model: process.env.TOGETHER_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  fireworks: {
    label: 'Fireworks AI', group: 'OpenAI format', mode: 'openai',
    base: 'https://api.fireworks.ai/inference/v1', key: process.env.FIREWORKS_API_KEY || '',
    model: process.env.FIREWORKS_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  xai: {
    label: 'xAI', group: 'OpenAI format', mode: 'openai',
    base: 'https://api.x.ai/v1', key: process.env.XAI_API_KEY || '',
    model: process.env.XAI_MODEL || '', models: ['grok-3'],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  gemini: {
    label: 'Google Gemini', group: 'OpenAI format', mode: 'openai',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai', key: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || '', models: ['gemini-2.5-pro'],
    requiresBaseUrl: true, requiresKey: true, showKey: true
  },
  ollama: {
    label: 'Ollama (local)', group: 'Local', mode: 'openai', local: true,
    base: ollamaBase(process.env.OLLAMA_URL), key: process.env.OLLAMA_API_KEY || '',
    model: process.env.OLLAMA_MODEL || 'llama3.2', models: [],
    requiresBaseUrl: true, requiresKey: false, showKey: false
  },
  lmstudio: {
    label: 'LM Studio (local)', group: 'Local', mode: 'openai', local: true,
    base: 'http://127.0.0.1:1234/v1', key: process.env.LMSTUDIO_API_KEY || '',
    model: process.env.LMSTUDIO_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: false, showKey: false
  },
  'custom-anthropic': {
    label: 'Custom (Anthropic format)', group: 'Custom', mode: 'anthropic', credential: 'auth-token',
    base: process.env.CUSTOM_ANTHROPIC_BASE_URL || '', key: process.env.CUSTOM_ANTHROPIC_API_KEY || '',
    model: process.env.CUSTOM_ANTHROPIC_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: false, showKey: true
  },
  'custom-openai': {
    label: 'Custom (OpenAI format)', group: 'Custom', mode: 'openai',
    base: process.env.CUSTOM_OPENAI_BASE_URL || '', key: process.env.CUSTOM_OPENAI_API_KEY || '',
    model: process.env.CUSTOM_OPENAI_MODEL || '', models: [],
    requiresBaseUrl: true, requiresKey: false, showKey: true
  }
};

let current = Object.hasOwn(specs, process.env.MODEL_PROVIDER) ? process.env.MODEL_PROVIDER : 'claude-code';
if (process.env.MODEL_NAME) specs[current].model = process.env.MODEL_NAME.trim();
if (current !== 'claude-code') {
  if (process.env.MODEL_BASE_URL) {
    specs[current].base = specs[current].mode === 'anthropic'
      ? anthropicBase(process.env.MODEL_BASE_URL, specs[current].base, specs[current].label)
      : checkedBase(process.env.MODEL_BASE_URL, specs[current].base, specs[current].label);
  }
  if (process.env.MODEL_API_KEY) specs[current].key = process.env.MODEL_API_KEY.trim();
}

const configuredTimeout = Number(process.env.REQUEST_TIMEOUT_MS);
const testTimeout = Number.isFinite(configuredTimeout) && configuredTimeout >= 5000
  ? Math.min(configuredTimeout, 120000) : 60000;

export function modelSettings() {
  return {
    provider: current,
    providers: Object.entries(specs).map(([id, value]) => ({
      id, label: value.label, group: value.group, mode: value.mode,
      model: value.model, models: value.models ?? [], baseUrl: value.base,
      requiresBaseUrl: value.requiresBaseUrl, requiresKey: value.requiresKey, showKey: value.showKey,
      keySet: Boolean(value.key)
    }))
  };
}

export function setModelSettings(input) {
  const id = input?.provider;
  if (typeof id !== 'string' || !Object.hasOwn(specs, id)) throw new Error('Choose a supported model provider.');
  const next = { ...specs[id] };
  if (typeof input.model === 'string') {
    const model = input.model.trim();
    if (model.length > 200 || /[\x00-\x1f]/.test(model)) throw new Error('Enter a valid model name.');
    if (model && !modelPattern.test(model)) {
      throw new Error('Use a model name without spaces, for example deepseek-chat or anthropic/claude-sonnet-4.5.');
    }
    next.model = model || (id === 'claude-code' ? 'sonnet' : '');
  }
  if (next.requiresBaseUrl) {
    if (typeof input.baseUrl !== 'string' || !input.baseUrl.trim()) throw new Error('Enter the base URL for ' + next.label + '.');
    next.base = next.mode === 'anthropic'
      ? anthropicBase(input.baseUrl.trim(), next.base, next.label)
      : checkedBase(input.baseUrl.trim(), next.base, next.label);
  }
  if (input.clearKey === true) next.key = '';
  else if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    const key = input.apiKey.trim();
    if (key.length > 500 || /[\x00-\x20\x7f]/.test(key)) throw new Error('The API key is invalid.');
    next.key = key;
  }
  if (next.requiresKey && !next.key) throw new Error('Add the ' + next.label + ' API key.');
  specs[id] = next;
  current = id;
  return modelSettings();
}

export function modelConnection({ listOnly = false } = {}) {
  const info = specs[current];
  if (info.mode !== 'login') {
    if (!info.base) throw new Error('Add the base URL for ' + info.label + ' in Model connection first.');
    if (info.requiresKey && !info.key) throw new Error('Add the ' + info.label + ' API key in Model connection first.');
    if (!listOnly && !info.model) throw new Error('Select or enter a model in Model connection first.');
  }
  return {
    id: current, label: info.label, mode: info.mode, credential: info.credential,
    model: info.model || (info.mode === 'login' ? 'sonnet' : ''),
    base: info.base, key: info.key
  };
}

function authHeaders(connection) {
  if (connection.mode === 'anthropic') {
    const headers = { 'anthropic-version': '2023-06-01' };
    if (connection.key) {
      if (connection.credential === 'api-key') headers['x-api-key'] = connection.key;
      else headers.authorization = 'Bearer ' + connection.key;
    }
    return headers;
  }
  return connection.key ? { authorization: 'Bearer ' + connection.key } : {};
}

function httpError(label, status) {
  return new Error(label + ' returned HTTP ' + status + '.' +
    (status === 401 || status === 403 ? ' Check the API key and its permissions.' :
      status === 404 ? ' Check the base URL and the model name.' :
        status === 429 ? ' Check rate limits and quota.' : ' Check the selected model and endpoint.'));
}

async function fetchJson(url, options, timeout, label) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(timeout),
      redirect: 'error'
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error(label + ' did not respond before the timeout.');
    if (error instanceof TypeError) throw new Error('Could not reach ' + label + '. Check the base URL and the connection.');
    throw error;
  }
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* Keep the status and a short text below. */ }
  if (!response.ok) {
    const raw = data?.error?.message || data?.message || data?.detail || text.replace(/\s+/g, ' ').slice(0, 240);
    const detail = typeof raw === 'string' ? raw : '';
    const error = httpError(label, response.status);
    if (detail) error.message += ' ' + detail.slice(0, 240);
    throw error;
  }
  return data;
}

async function listModels(connection) {
  const url = connection.mode === 'anthropic'
    ? connection.base.replace(/\/+$/, '') + '/v1/models?limit=100'
    : openAiModelsEndpoint(connection.base);
  const data = await fetchJson(url, { headers: authHeaders(connection) }, testTimeout, connection.label);
  const items = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
  return [...new Set(items.map((item) => typeof item === 'string' ? item : item?.id)
    .filter((id) => typeof id === 'string' && id.length < 201))].sort().slice(0, 300);
}

async function pingModel(connection) {
  const line = [{ role: 'user', content: 'Reply with OK.' }];
  if (connection.mode === 'anthropic') {
    const url = connection.base.replace(/\/+$/, '') + '/v1/messages';
    const body = { model: connection.model, max_tokens: 64, messages: line };
    const data = await fetchJson(url, {
      method: 'POST', headers: { ...authHeaders(connection), 'content-type': 'application/json' }, body: JSON.stringify(body)
    }, testTimeout, connection.label);
    const text = (data?.content || []).filter((block) => block.type === 'text').map((block) => block.text).join('');
    if (!text.trim()) throw new Error(connection.label + ' is reachable but returned no text.');
    return;
  }
  const send = (body) => fetchJson(openAiEndpoint(connection.base), {
    method: 'POST', headers: { ...authHeaders(connection), 'content-type': 'application/json' }, body: JSON.stringify(body)
  }, testTimeout, connection.label);
  let data;
  try { data = await send({ model: connection.model, max_tokens: 512, messages: line, stream: false }); }
  catch (error) {
    if (!/max_completion_tokens/i.test(error.message)) throw error;
    data = await send({ model: connection.model, max_completion_tokens: 512, messages: line, stream: false });
  }
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new Error(connection.label + ' is reachable but returned no text.');
}

export async function testModelConnection() {
  const connection = modelConnection({ listOnly: true });
  if (connection.mode === 'login') return testClaudeCode();
  let models = [];
  let listError = null;
  try {
    models = await listModels(connection);
  } catch (error) { listError = error; }
  // Some providers publish a model list without a key. A test prompt is the
  // only way to prove that the key and the selected model really work.
  if (connection.model) {
    await pingModel(connection);
    return {
      label: connection.label, models,
      note: models.length ? 'The key and the model work.' : 'The model answered. It did not list models.'
    };
  }
  if (listError) throw new Error(listError.message + ' Add the model name, then save and test again.');
  if (!models.length) throw new Error(connection.label + ' is reachable but listed no models. Type the model name, then save and test again.');
  return { label: connection.label, models, note: 'Choose a model above, then test again to check the key.' };
}

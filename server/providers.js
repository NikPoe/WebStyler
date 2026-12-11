import { loadConfig } from './config.js';

export const OLLAMA_HOST = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '');

export const PROVIDERS = [
  {
    id: 'ollama',
    label: 'Ollama (local)',
    kind: 'local',
    env: [],
    modelsEndpoint: OLLAMA_HOST + '/api/tags'
  },
  {
    id: 'anthropic',
    label: 'Claude API',
    kind: 'cloud',
    env: ['ANTHROPIC_API_KEY']
  },
  {
    id: 'openai',
    label: 'ChatGPT API',
    kind: 'cloud',
    env: ['OPENAI_API_KEY']
  }
];

export class ProviderError extends Error {
  constructor(message, status = 502, details = null) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.details = details;
  }
}

export function getProvider(id) {
  return PROVIDERS.find((provider) => provider.id === id) ?? null;
}

function timeoutSignal(ms) {
  return AbortSignal.timeout(ms);
}

async function readBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function failure(provider, response, body) {
  const detail = typeof body === 'string' ? body.slice(0, 400) : body?.error?.message ?? body?.message ?? JSON.stringify(body);
  return new ProviderError(provider.label + ' request failed (HTTP ' + response.status + '): ' + detail, response.status, body);
}

export async function providerStatus(id) {
  const provider = getProvider(id);
  if (!provider) throw new ProviderError('Unknown provider: ' + id, 400);
  const { models } = await loadConfig();
  const state = { id, label: provider.label, kind: provider.kind, model: models[id], env: provider.env, ready: false };

  if (id === 'ollama') {
    try {
      const response = await fetch(OLLAMA_HOST + '/api/tags', { signal: timeoutSignal(1500) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const body = await response.json();
      state.ready = true;
      state.models = (body.models ?? []).map((entry) => entry.name);
      state.endpoint = OLLAMA_HOST;
    } catch (error) {
      state.reason = 'Ollama is not reachable at ' + OLLAMA_HOST + '. Start it with "ollama serve".';
      state.error = error.message;
    }
    return state;
  }

  const key = process.env[provider.env[0]];
  if (!key) {
    state.reason = 'Set ' + provider.env[0] + ' in the environment to use ' + provider.label + '.';
    return state;
  }
  state.ready = true;
  return state;
}

export async function listProviderStatus() {
  return Promise.all(PROVIDERS.map((provider) => providerStatus(provider.id)));
}

function splitMessages(messages) {
  const system = [];
  const turns = [];
  for (const message of messages) {
    const role = message.role === 'assistant' ? 'assistant' : message.role === 'system' ? 'system' : 'user';
    const content = String(message.content ?? '');
    if (role === 'system') system.push(content);
    else turns.push({ role, content });
  }
  return { system: system.join('\n\n'), turns };
}

export async function chat({ provider: providerId, messages, model, temperature = 0.4, maxTokens = 1200 }) {
  const config = await loadConfig();
  const id = providerId ?? config.provider;
  const provider = getProvider(id);
  if (!provider) throw new ProviderError('Unknown provider: ' + id, 400);
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new ProviderError('messages must be a non-empty array.', 400);
  }
  const chosenModel = model || config.models[id];
  const { system, turns } = splitMessages(messages);

  if (id === 'ollama') {
    let response;
    try {
      response = await fetch(OLLAMA_HOST + '/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: chosenModel, messages, stream: false, options: { temperature } }),
        signal: timeoutSignal(120000)
      });
    } catch (error) {
      throw new ProviderError('Cannot reach Ollama at ' + OLLAMA_HOST + '. Start it with "ollama serve".', 503, error.message);
    }
    const body = await readBody(response);
    if (!response.ok) throw failure(provider, response, body);
    return { provider: id, model: chosenModel, text: body?.message?.content ?? '', usage: body?.eval_count ? { tokens: body.eval_count } : null };
  }

  if (id === 'anthropic') {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new ProviderError('ANTHROPIC_API_KEY is not set.', 401);
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: chosenModel,
        max_tokens: maxTokens,
        temperature,
        ...(system ? { system } : {}),
        messages: turns.filter((turn) => turn.content)
      }),
      signal: timeoutSignal(120000)
    });
    const body = await readBody(response);
    if (!response.ok) throw failure(provider, response, body);
    const text = (body?.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('\n');
    return { provider: id, model: chosenModel, text, usage: body?.usage ?? null };
  }

  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new ProviderError('OPENAI_API_KEY is not set.', 401);
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + key
    },
    body: JSON.stringify({
      model: chosenModel,
      temperature,
      max_tokens: maxTokens,
      messages
    }),
    signal: timeoutSignal(120000)
  });
  const body = await readBody(response);
  if (!response.ok) throw failure(provider, response, body);
  return {
    provider: id,
    model: chosenModel,
    text: body?.choices?.[0]?.message?.content ?? '',
    usage: body?.usage ?? null
  };
}

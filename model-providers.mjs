// Provider selection and API shapes adapted from WebStyler test-backend (2a6783b).
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { claudeModels, testClaudeCode } from './claude-code.mjs';

for (const path of ['.env', 'backend/.env']) {
  try { process.loadEnvFile(fileURLToPath(new URL(path, import.meta.url))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

// Curated model names, newest first. Model connection also lists the models a
// key or a local server reports, so an older or newer name still works.
const codexModels = ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6-luna'];
const openaiModels = ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'];
const anthropicModels = ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];

const specs = {
  'claude-code': { label: 'Claude Code', model: process.env.CLAUDE_CODE_MODEL || 'sonnet', choices: claudeModels },
  codex: { label: 'Codex CLI', model: process.env.CODEX_MODEL || '', choices: codexModels },
  ollama: { label: 'Ollama', model: process.env.OLLAMA_MODEL || 'llama3.2', choices: [] },
  openai: { label: 'OpenAI API', model: process.env.OPENAI_MODEL || '', key: process.env.OPENAI_API_KEY || '', choices: openaiModels },
  anthropic: { label: 'Anthropic API', model: process.env.ANTHROPIC_MODEL || '', key: process.env.ANTHROPIC_API_KEY || '', choices: anthropicModels }
};

function baseUrl(value, defaultUrl) {
  const url = new URL(value || defaultUrl);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Enter a plain HTTP or HTTPS base URL.');
  }
  return url.href.replace(/\/+$/, '');
}

let ollamaUrl = baseUrl(process.env.OLLAMA_URL, 'http://127.0.0.1:11434');
const openaiUrl = baseUrl(process.env.OPENAI_BASE_URL, 'https://api.openai.com');
const anthropicUrl = baseUrl(process.env.ANTHROPIC_BASE_URL, 'https://api.anthropic.com');
let current = Object.hasOwn(specs, process.env.MODEL_PROVIDER) ? process.env.MODEL_PROVIDER : 'claude-code';
const configuredTimeout = Number(process.env.REQUEST_TIMEOUT_MS);
const timeout = Number.isFinite(configuredTimeout) && configuredTimeout >= 5000
  ? Math.min(configuredTimeout, 240000) : 180000;

export const codexExecutable = () => process.env.WEBSTYLER_CODEX || (process.platform === 'win32' ? 'codex.exe' : 'codex');

export function modelSettings() {
  return {
    provider: current,
    ollamaUrl,
    providers: Object.entries(specs).map(([id, value]) => ({
      id, label: value.label, model: value.model, models: value.choices ?? [],
      requiresKey: Object.hasOwn(value, 'key'), keySet: Boolean(value.key)
    }))
  };
}

export function setModelSettings(input) {
  const id = input?.provider;
  if (typeof id !== 'string' || !Object.hasOwn(specs, id)) throw new Error('Choose a supported model provider.');
  const next = { ...specs[id] };
  let nextOllama = ollamaUrl;
  if (typeof input.model === 'string') {
    const model = input.model.trim();
    if (model.length > 200 || /[\x00-\x1f]/.test(model)) throw new Error('Enter a valid model name.');
    if (model && ['claude-code', 'codex'].includes(id) && !/^[a-z0-9][a-z0-9._:-]{0,199}$/i.test(model)) {
      throw new Error(id === 'claude-code'
        ? 'Use a model alias such as sonnet, opus or haiku, or a full model name.'
        : 'Use a Codex model name such as gpt-6.2-sol.');
    }
    next.model = model;
  }
  if (id === 'ollama' && typeof input.ollamaUrl === 'string' && input.ollamaUrl !== ollamaUrl) {
    const address = baseUrl(input.ollamaUrl.trim(), 'http://127.0.0.1:11434');
    const hostname = new URL(address).hostname;
    if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
      throw new Error('Enter a local Ollama address. For a trusted remote server, set OLLAMA_URL at startup.');
    }
    nextOllama = address;
  }
  if (Object.hasOwn(next, 'key')) {
    if (input.clearKey === true) next.key = '';
    else if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
      const key = input.apiKey.trim();
      if (key.length > 500 || /[\x00-\x20\x7f]/.test(key)) throw new Error('The API key is invalid.');
      next.key = key;
    }
  }
  specs[id] = next;
  ollamaUrl = nextOllama;
  current = id;
  return modelSettings();
}

export function modelConnection({ listOnly = false } = {}) {
  const info = specs[current];
  if (Object.hasOwn(info, 'key') && !info.key) throw new Error('Add the ' + info.label + ' key in Model connection first.');
  if (!listOnly && current !== 'codex' && !info.model) throw new Error('Select or enter a model in Model connection first.');
  return { id: current, ...info, base: { ollama: ollamaUrl, openai: openaiUrl, anthropic: anthropicUrl }[current] };
}

function publicHeaders(connection) {
  if (connection.id === 'openai') return { authorization: 'Bearer ' + connection.key };
  if (connection.id === 'anthropic') return { 'x-api-key': connection.key, 'anthropic-version': '2023-06-01' };
  return {};
}

async function request(connection, route, body, maxTime) {
  try {
    const response = await fetch(connection.base + route, {
      method: body ? 'POST' : 'GET',
      headers: { ...publicHeaders(connection), ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(maxTime),
      redirect: 'error'
    });
    if (!response.ok) throw new Error(connection.label + ' returned HTTP ' + response.status +
      (response.status === 401 || response.status === 403 ? '. Check the API key and its permissions.' :
        response.status === 429 ? '. Check rate limits and quota.' : '. Check the selected model and endpoint.'));
    return await response.json();
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error(connection.label + ' did not respond before the timeout.');
    if (error instanceof TypeError || error instanceof SyntaxError) throw new Error('Could not read the response from ' + connection.label + '. Check the endpoint and connection.');
    throw error;
  }
}

export async function testModelConnection() {
  const connection = modelConnection({ listOnly: true });
  if (connection.id === 'claude-code') return testClaudeCode();
  if (connection.id === 'codex') {
    await new Promise((resolve, reject) => {
      execFile(codexExecutable(), ['login', 'status'], { timeout: 10000, windowsHide: true }, (error) =>
        error ? reject(new Error('Codex CLI is unavailable or not signed in. Run codex login in your terminal.')) : resolve());
    });
    return { label: connection.label, models: [] };
  }
  const route = connection.id === 'ollama' ? '/api/tags' : connection.id === 'anthropic' ? '/v1/models?limit=100' : '/v1/models';
  const payload = await request(connection, route, null, 10000);
  const items = connection.id === 'ollama' ? payload.models?.map((item) => item.name) : payload.data?.map((item) => item.id);
  const models = [...new Set((items ?? []).filter((id) => typeof id === 'string' && id.length < 201))].sort().slice(0, 250);
  return { label: connection.label, models };
}

export async function askProvider(connection, prompt, schema) {
  const messages = [{ role: 'user', content: prompt }];
  const cap = 16384;
  const common = { model: connection.model, messages };
  let result;
  let text;
  if (connection.id === 'ollama') {
    result = await request(connection, '/api/chat', {
      ...common, stream: false, format: schema,
      options: { num_ctx: Math.min(131072, Math.max(16384, Math.ceil(prompt.length / 2.5) + cap)), num_predict: cap, temperature: 0.3 }
    }, timeout);
    text = result.message?.content;
    if (result.done_reason === 'length') throw new Error('Ollama reached its output limit. Try a smaller project or another model.');
  } else if (connection.id === 'anthropic') {
    result = await request(connection, '/v1/messages', {
      ...common, max_tokens: cap, output_config: { format: { type: 'json_schema', schema } }
    }, timeout);
    text = result.content?.filter((block) => block.type === 'text').map((block) => block.text).join('');
    if (result.stop_reason === 'max_tokens') throw new Error('Anthropic API reached its output limit. Try a smaller project.');
  } else {
    result = await request(connection, '/v1/chat/completions', {
      ...common, max_completion_tokens: cap,
      response_format: { type: 'json_schema', json_schema: { name: 'website_redesign', strict: true, schema } }
    }, timeout);
    text = result.choices?.[0]?.message?.content;
    if (result.choices?.[0]?.finish_reason === 'length') throw new Error('OpenAI API reached its output limit. Try a smaller project.');
  }
  try { return JSON.parse(text); }
  catch { throw new Error(connection.label + ' did not return a valid redesign. Check whether the model supports structured JSON output.'); }
}

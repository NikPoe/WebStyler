import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

export const PROVIDER_IDS = ['ollama', 'anthropic', 'openai'];

export const DEFAULT_MODELS = {
  ollama: process.env.OLLAMA_MODEL || 'llama3.2',
  anthropic: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5',
  openai: process.env.OPENAI_MODEL || 'gpt-4o-mini'
};

let cache = null;

export async function loadConfig() {
  if (cache) return cache;
  let stored = {};
  try {
    stored = JSON.parse(await readFile(CONFIG_FILE, 'utf8'));
  } catch {
    /* First run: use the defaults. */
  }
  const provider = PROVIDER_IDS.includes(stored.provider) ? stored.provider : 'ollama';
  const models = { ...DEFAULT_MODELS };
  for (const id of PROVIDER_IDS) {
    if (typeof stored.models?.[id] === 'string' && stored.models[id].trim()) {
      models[id] = stored.models[id].trim();
    }
  }
  cache = { provider, models };
  return cache;
}

export async function saveConfig(patch = {}) {
  const current = await loadConfig();
  const next = {
    provider: patch.provider ?? current.provider,
    models: { ...current.models, ...(patch.models ?? {}) }
  };

  if (!PROVIDER_IDS.includes(next.provider)) {
    throw new Error('Provider must be one of: ' + PROVIDER_IDS.join(', ') + '.');
  }
  if (patch.model !== undefined) {
    if (typeof patch.model !== 'string' || !patch.model.trim()) {
      throw new Error('Model must be a non-empty string.');
    }
    next.models[next.provider] = patch.model.trim();
  }
  for (const id of PROVIDER_IDS) {
    if (typeof next.models[id] !== 'string' || !next.models[id].trim()) {
      throw new Error('Model for ' + id + ' must be a non-empty string.');
    }
    next.models[id] = next.models[id].trim();
  }

  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(CONFIG_FILE, JSON.stringify(next, null, 2) + '\n');
  cache = next;
  return next;
}

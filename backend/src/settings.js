import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";

const ENV_PATH = fileURLToPath(new URL("../.env", import.meta.url));

const PROVIDER_IDS = ["ollama", "anthropic", "openai"];
const FIELD_ENV = {
  defaultProvider: "MODEL_PROVIDER",
  ollamaUrl: "OLLAMA_URL",
  ollamaModel: "OLLAMA_MODEL",
  anthropicModel: "ANTHROPIC_MODEL",
  anthropicBaseUrl: "ANTHROPIC_BASE_URL",
  openaiModel: "OPENAI_MODEL",
  openaiBaseUrl: "OPENAI_BASE_URL",
  requestTimeoutMs: "REQUEST_TIMEOUT_MS",
  corsOrigin: "CORS_ORIGIN",
};
const SECRET_FIELDS = {
  anthropicApiKey: "ANTHROPIC_API_KEY",
  openaiApiKey: "OPENAI_API_KEY",
};

const inputError = (message) => Object.assign(new Error(message), { status: 400 });

const currentValues = () => ({
  defaultProvider: config.defaultProvider,
  ollamaUrl: process.env.OLLAMA_URL || "http://127.0.0.1:11434",
  ollamaModel: process.env.OLLAMA_MODEL || "llama3.2",
  anthropicModel: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
  anthropicBaseUrl: process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com",
  openaiModel: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  openaiBaseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com",
  requestTimeoutMs: config.requestTimeoutMs,
  corsOrigin: config.corsOrigin,
});

export function readSettings() {
  return {
    values: {
      ...currentValues(),
      anthropicKeySet: Boolean(process.env.ANTHROPIC_API_KEY),
      openaiKeySet: Boolean(process.env.OPENAI_API_KEY),
    },
    server: { host: config.host, port: config.port, envFile: ".env" },
  };
}

function oneLine(value, label, { max = 200 } = {}) {
  const text = String(value ?? "").trim();
  if (!text) throw inputError(`${label} must not be empty.`);
  if (text.length > max) throw inputError(`${label} is too long.`);
  if (/[\r\n]/.test(text)) throw inputError(`${label} must be one line.`);
  return text;
}

function httpUrl(value, label) {
  const text = oneLine(value, label, { max: 400 });
  let url;
  try {
    url = new URL(text);
  } catch {
    throw inputError(`${label} must be a valid URL.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw inputError(`${label} must start with http:// or https://.`);
  }
  return text.replace(/\/+$/, "");
}

function formatEnvValue(value) {
  if (/[\s#'"]/.test(value)) return JSON.stringify(value);
  return value;
}

// Update managed keys in backend/.env and keep comments and other lines.
async function writeEnvFile(updates) {
  let lines = [];
  try {
    lines = (await readFile(ENV_PATH, "utf8")).split(/\r?\n/);
  } catch {
    // No .env file yet. Create one below.
  }
  const pending = new Map(updates);
  const next = lines.map((line) => {
    const match = /^\s*([A-Z][A-Z0-9_]*)\s*=/.exec(line);
    if (!match || !pending.has(match[1])) return line;
    const key = match[1];
    const value = pending.get(key);
    pending.delete(key);
    return `${key}=${formatEnvValue(value)}`;
  });
  for (const [key, value] of pending) {
    if (value !== "") next.push(`${key}=${formatEnvValue(value)}`);
  }
  while (next.length > 0 && next[next.length - 1] === "") next.pop();
  await writeFile(ENV_PATH, `${next.join("\n")}\n`, "utf8");
}

export async function updateSettings(input = {}) {
  const current = currentValues();
  const provider = String(input.defaultProvider ?? current.defaultProvider).toLowerCase();
  if (!PROVIDER_IDS.includes(provider)) {
    throw inputError(`Default provider must be one of: ${PROVIDER_IDS.join(", ")}.`);
  }

  const timeout = Number(input.requestTimeoutMs ?? current.requestTimeoutMs);
  if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 600_000) {
    throw inputError("Request timeout must be a whole number from 1000 to 600000 milliseconds.");
  }

  const values = {
    defaultProvider: provider,
    ollamaUrl: httpUrl(input.ollamaUrl ?? current.ollamaUrl, "Ollama URL"),
    ollamaModel: oneLine(input.ollamaModel ?? current.ollamaModel, "Ollama model"),
    anthropicModel: oneLine(input.anthropicModel ?? current.anthropicModel, "Claude model"),
    anthropicBaseUrl: httpUrl(input.anthropicBaseUrl ?? current.anthropicBaseUrl, "Claude base URL"),
    openaiModel: oneLine(input.openaiModel ?? current.openaiModel, "ChatGPT model"),
    openaiBaseUrl: httpUrl(input.openaiBaseUrl ?? current.openaiBaseUrl, "ChatGPT base URL"),
    requestTimeoutMs: timeout,
    corsOrigin: oneLine(input.corsOrigin ?? current.corsOrigin, "CORS origin", { max: 200 }),
  };

  const updates = new Map();
  for (const [field, envKey] of Object.entries(FIELD_ENV)) {
    updates.set(envKey, String(values[field]));
  }
  // A string sets a key, null clears it, and an absent field keeps the key.
  for (const [field, envKey] of Object.entries(SECRET_FIELDS)) {
    if (!(field in input)) continue;
    if (input[field] === null) {
      updates.set(envKey, "");
      continue;
    }
    const secret = String(input[field]).trim();
    if (!secret) continue;
    if (secret.length > 500 || /[\r\n]/.test(secret)) throw inputError("API key is not valid.");
    updates.set(envKey, secret);
  }

  await writeEnvFile(updates);

  for (const [key, value] of updates) {
    if (value === "") delete process.env[key];
    else process.env[key] = value;
  }
  config.defaultProvider = process.env.MODEL_PROVIDER || "ollama";
  config.requestTimeoutMs = Number(process.env.REQUEST_TIMEOUT_MS) || 120_000;
  config.corsOrigin = process.env.CORS_ORIGIN || "*";

  return readSettings();
}

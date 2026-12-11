import { config } from "./config.js";

const trimBase = (value) => value.replace(/\/+$/, "");

async function errorMessage(response) {
  const text = await response.text().catch(() => "");
  try {
    const data = JSON.parse(text);
    return data?.error?.message || data?.error || text || `HTTP ${response.status}`;
  } catch {
    return text || `HTTP ${response.status}`;
  }
}

const ollamaBase = () => trimBase(process.env.OLLAMA_URL || "http://127.0.0.1:11434");
const anthropicBase = () => trimBase(process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com");
const openaiBase = () => trimBase(process.env.OPENAI_BASE_URL || "https://api.openai.com");

const ollama = {
  id: "ollama",
  label: "Ollama",
  description: "Local models through the Ollama API. No API key needed.",
  requiresApiKey: false,
  apiKeyEnv: null,
  defaultModel: () => process.env.OLLAMA_MODEL || "llama3.2",
  isConfigured: () => true,
  async listModels() {
    const response = await fetch(`${ollamaBase()}/api/tags`, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`Ollama responded with ${response.status}.`);
    const data = await response.json();
    return (data.models || []).map((model) => model.name);
  },
  async chat({ model, system, messages, temperature = 0.7, json = false }) {
    const response = await fetch(`${ollamaBase()}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: model || ollama.defaultModel(),
        stream: false,
        ...(json ? { format: "json" } : {}),
        options: { temperature },
        messages: [...(system ? [{ role: "system", content: system }] : []), ...messages],
      }),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
    if (!response.ok) throw new Error(`Ollama: ${await errorMessage(response)}`);
    const data = await response.json();
    return {
      text: data.message?.content ?? "",
      model: data.model || model,
      usage: { input: data.prompt_eval_count ?? null, output: data.eval_count ?? null },
    };
  },
};

const anthropic = {
  id: "anthropic",
  label: "Claude API",
  description: "Anthropic Claude through the Messages API.",
  requiresApiKey: true,
  apiKeyEnv: "ANTHROPIC_API_KEY",
  defaultModel: () => process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
  isConfigured: () => Boolean(process.env.ANTHROPIC_API_KEY),
  async listModels() {
    const response = await fetch(`${anthropicBase()}/v1/models?limit=100`, {
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Claude: ${await errorMessage(response)}`);
    const data = await response.json();
    return (data.data || []).map((model) => model.id);
  },
  async chat({ model, system, messages, temperature = 0.7 }) {
    const response = await fetch(`${anthropicBase()}/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: model || anthropic.defaultModel(),
        max_tokens: 2048,
        temperature,
        ...(system ? { system } : {}),
        messages,
      }),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
    if (!response.ok) throw new Error(`Claude: ${await errorMessage(response)}`);
    const data = await response.json();
    return {
      text: (data.content || []).filter((block) => block.type === "text").map((block) => block.text).join(""),
      model: data.model || model,
      usage: { input: data.usage?.input_tokens ?? null, output: data.usage?.output_tokens ?? null },
    };
  },
};

const openai = {
  id: "openai",
  label: "ChatGPT API",
  description: "OpenAI models through the Chat Completions API.",
  requiresApiKey: true,
  apiKeyEnv: "OPENAI_API_KEY",
  defaultModel: () => process.env.OPENAI_MODEL || "gpt-4.1-mini",
  isConfigured: () => Boolean(process.env.OPENAI_API_KEY),
  async listModels() {
    const response = await fetch(`${openaiBase()}/v1/models`, {
      headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`OpenAI: ${await errorMessage(response)}`);
    const data = await response.json();
    return (data.data || []).map((model) => model.id);
  },
  async chat({ model, system, messages, temperature = 0.7, json = false }) {
    const response = await fetch(`${openaiBase()}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: model || openai.defaultModel(),
        temperature,
        ...(json ? { response_format: { type: "json_object" } } : {}),
        messages: [...(system ? [{ role: "system", content: system }] : []), ...messages],
      }),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
    if (!response.ok) throw new Error(`OpenAI: ${await errorMessage(response)}`);
    const data = await response.json();
    return {
      text: data.choices?.[0]?.message?.content ?? "",
      model: data.model || model,
      usage: { input: data.usage?.prompt_tokens ?? null, output: data.usage?.completion_tokens ?? null },
    };
  },
};

export const providers = { ollama, anthropic, openai };

export function resolveProvider(id) {
  const key = String(id || config.defaultProvider).toLowerCase();
  const provider = providers[key];
  if (!provider) {
    throw Object.assign(new Error(`Unknown provider "${id}". Use one of: ${Object.keys(providers).join(", ")}.`), { status: 400 });
  }
  if (provider.requiresApiKey && !provider.isConfigured()) {
    throw Object.assign(new Error(`${provider.label} is not configured. Set ${provider.apiKeyEnv} in backend/.env.`), { status: 400 });
  }
  return provider;
}

export async function listProviders() {
  const summary = await Promise.all(
    Object.values(providers).map(async (provider) => {
      const item = {
        id: provider.id,
        label: provider.label,
        description: provider.description,
        requiresApiKey: provider.requiresApiKey,
        apiKeyEnv: provider.apiKeyEnv,
        configured: provider.isConfigured(),
        defaultModel: provider.defaultModel(),
        models: [],
        reachable: null,
      };
      if (item.configured) {
        try {
          item.models = await provider.listModels();
          item.reachable = true;
        } catch (error) {
          item.reachable = false;
          item.error = error instanceof Error ? error.message : String(error);
        }
      }
      return item;
    }),
  );
  return { defaultProvider: config.defaultProvider, providers: summary };
}

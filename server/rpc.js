import { loadConfig, saveConfig } from './config.js';
import { chat, listProviderStatus, PROVIDERS, ProviderError } from './providers.js';
import { designStyle, designTokens, normalizeDesign, profileSummary } from './styles.js';

const TOOL_LIST = [
  {
    name: 'list_providers',
    title: 'List model providers',
    description: 'List the available model providers (Ollama, Claude API, ChatGPT API), their selected model, and whether each is ready to use.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'set_provider',
    title: 'Choose model provider',
    description: 'Select the active model provider and optionally set its model name. The choice is saved for the HTTP API and later MCP calls.',
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string', enum: PROVIDERS.map((provider) => provider.id), description: 'Provider id.' },
        model: { type: 'string', description: 'Optional model name, for example "llama3.2", "claude-sonnet-4-5" or "gpt-4o-mini".' }
      },
      required: ['provider'],
      additionalProperties: false
    }
  },
  {
    name: 'list_styles',
    title: 'List style presets',
    description: 'List the style presets that the style lab can blend, with their colors, fonts and mood.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'design_style',
    title: 'Design a style from a prompt',
    description: 'Ask the chosen model provider to turn a style request into a valid design (two presets, mix, spacing, optional accent color). Returns design tokens and CSS.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'What the site should feel like, for example "warm editorial look for an architecture studio".' },
        provider: { type: 'string', enum: PROVIDERS.map((provider) => provider.id), description: 'Optional provider override for this call.' },
        model: { type: 'string', description: 'Optional model override for this call.' }
      },
      required: ['prompt'],
      additionalProperties: false
    }
  },
  {
    name: 'design_tokens',
    title: 'Get design tokens',
    description: 'Turn explicit design values (base, blend, mix, spacing, accent) into CSS variables and a :root block. Does not call a model.',
    inputSchema: {
      type: 'object',
      properties: {
        base: { type: 'integer', minimum: 0, maximum: 5, description: 'Primary preset index.' },
        blend: { type: 'integer', minimum: 0, maximum: 5, description: 'Secondary preset index.' },
        mix: { type: 'integer', minimum: 0, maximum: 100, description: 'Weight of the primary preset in percent.' },
        spacing: { type: 'integer', minimum: 65, maximum: 135, description: 'Spacing percent.' },
        accent: { type: ['string', 'null'], description: 'Optional hex accent color.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'chat',
    title: 'Chat with the chosen model',
    description: 'Send a chat conversation to the active provider (or an override) and return the reply text.',
    inputSchema: {
      type: 'object',
      properties: {
        messages: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              role: { type: 'string', enum: ['system', 'user', 'assistant'] },
              content: { type: 'string' }
            },
            required: ['role', 'content'],
            additionalProperties: false
          }
        },
        provider: { type: 'string', enum: PROVIDERS.map((provider) => provider.id) },
        model: { type: 'string' },
        temperature: { type: 'number', minimum: 0, maximum: 2 }
      },
      required: ['messages'],
      additionalProperties: false
    }
  }
];

function textContent(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
}

async function callTool(name, args = {}) {
  switch (name) {
    case 'list_providers': {
      const config = await loadConfig();
      return { active: config.provider, providers: await listProviderStatus() };
    }
    case 'set_provider': {
      const config = await saveConfig({ provider: args.provider, model: args.model });
      return { ok: true, ...config };
    }
    case 'list_styles':
      return { styles: profileSummary() };
    case 'design_style': {
      const result = await designStyle({ prompt: args.prompt, provider: args.provider, model: args.model });
      return result;
    }
    case 'design_tokens':
      return designTokens(normalizeDesign(args));
    case 'chat': {
      const result = await chat({
        provider: args.provider,
        model: args.model,
        messages: args.messages,
        temperature: args.temperature
      });
      return result;
    }
    default:
      throw new ToolNotFound(name);
  }
}

class ToolNotFound extends Error {
  constructor(name) {
    super('Unknown tool: ' + name);
    this.code = -32602;
  }
}

function rpcError(id, code, message, data) {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } };
}

export async function handleRpc(message) {
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return rpcError(message?.id ?? null, -32600, 'Invalid JSON-RPC request.');
  }
  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  try {
    let result;
    switch (method) {
      case 'initialize':
        result = {
          protocolVersion: '2025-06-18',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'siteforge', title: 'Siteforge Style Lab', version: '1.0.0' }
        };
        break;
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        result = {};
        break;
      case 'tools/list':
        result = { tools: TOOL_LIST };
        break;
      case 'tools/call': {
        const name = params?.name;
        const args = params?.arguments ?? {};
        if (typeof name !== 'string') throw Object.assign(new Error('Tool name is required.'), { code: -32602 });
        const output = await callTool(name, args);
        result = { content: textContent(output), structuredContent: output ?? null, isError: false };
        break;
      }
      default:
        if (isNotification) return null;
        return rpcError(id, -32601, 'Method not found: ' + method);
    }
    if (isNotification) return null;
    return { jsonrpc: '2.0', id, result };
  } catch (error) {
    if (isNotification) return null;
    const status = error instanceof ProviderError ? error.status : 500;
    const code = error.code ?? (status >= 400 && status < 500 ? -32602 : -32603);
    return rpcError(id, code, error.message || 'Internal error', error.details ?? undefined);
  }
}

export { TOOL_LIST };

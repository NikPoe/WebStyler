import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { config } from "./config.js";
import { askModel, listProviderStatus, suggestDesign } from "./service.js";
import { PRESET_NAMES } from "./design.js";
import { providers } from "./providers.js";

const ok = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });
const fail = (error) => ({
  isError: true,
  content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
});

const providerInput = z
  .enum(Object.keys(providers))
  .optional()
  .describe(`Model provider. Default: ${config.defaultProvider}.`);

const modelInput = z
  .string()
  .optional()
  .describe("Model id. Default: the provider's configured model.");

export function createMcpServer() {
  const server = new McpServer({ name: "siteforge-style-lab", version: "1.0.0" });

  server.registerTool(
    "list_providers",
    {
      title: "List model providers",
      description:
        "Show the available model providers (Ollama, Claude API, ChatGPT API), which ones are configured, and their models. Use this first to choose a provider and model.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        return ok(await listProviderStatus());
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "suggest_design",
    {
      title: "Suggest a Style Lab design",
      description:
        "Generate a Style Lab design for a brief. Returns a validated design (presets, mix, spacing, accent) and CSS tokens that match the WebStyler frontend.",
      inputSchema: {
        brief: z.string().describe("What the site is for, its audience and the wanted look."),
        provider: providerInput,
        model: modelInput,
      },
      annotations: { readOnlyHint: true },
    },
    async ({ brief, provider, model }) => {
      try {
        return ok(await suggestDesign({ brief, provider, model }));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "ask_model",
    {
      title: "Ask a model",
      description:
        "Send one prompt to the selected model provider and return the answer. Use list_providers to see what is available.",
      inputSchema: {
        prompt: z.string().describe("The user message."),
        system: z.string().optional().describe("Optional system prompt."),
        provider: providerInput,
        model: modelInput,
        temperature: z.number().min(0).max(2).optional().describe("Sampling temperature. Default 0.7."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ prompt, system, provider, model, temperature }) => {
      try {
        return ok(await askModel({ prompt, system, provider, model, temperature }));
      } catch (error) {
        return fail(error);
      }
    },
  );

  return server;
}

export { PRESET_NAMES };

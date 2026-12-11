import { config } from "./config.js";
import { computeTokens, normalizeDesign, parseJsonObject, PRESET_NAMES } from "./design.js";
import { listProviders, resolveProvider } from "./providers.js";

const DESIGN_SYSTEM = [
  "You are the design engine of the Siteforge Style Lab.",
  `Available style presets: ${PRESET_NAMES.join(", ")}.`,
  "Choose a design that fits the brief.",
  "Reply with one JSON object and nothing else.",
  'Schema: {"base":"<preset>","blend":"<other preset>","mix":<integer 0-100>,"spacing":<integer 65-135>,"accent":"<#rrggbb or null>"}',
  "base is the dominant preset. blend is the secondary preset. mix is the weight of base in percent.",
  "spacing scales the vertical space. accent sets the accent color.",
].join("\n");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const inputError = (message) => Object.assign(new Error(message), { status: 400 });

export async function listProviderStatus() {
  return listProviders();
}

export async function askModel({ prompt, system, provider, model, temperature } = {}) {
  const text = String(prompt ?? "").trim();
  if (!text) throw inputError("prompt must not be empty.");
  const chosen = resolveProvider(provider);
  const reply = await chosen.chat({
    model: model || chosen.defaultModel(),
    system,
    messages: [{ role: "user", content: text }],
    temperature: typeof temperature === "number" ? temperature : 0.7,
  });
  return {
    provider: chosen.id,
    model: reply.model,
    text: reply.text,
    usage: reply.usage,
  };
}

export async function suggestDesign({ brief, provider, model } = {}) {
  const text = String(brief ?? "").trim();
  if (!text) throw inputError("brief must not be empty.");
  const chosen = resolveProvider(provider);
  const modelId = model || chosen.defaultModel();
  const messages = [{ role: "user", content: `Design brief: ${text}` }];
  let lastError = new Error("No reply yet.");

  // One repair attempt when a model returns unusable JSON.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const reply = await chosen.chat({
      model: modelId,
      system: DESIGN_SYSTEM,
      messages,
      temperature: 0.4,
      json: true,
    });
    try {
      const design = normalizeDesign(parseJsonObject(reply.text));
      return {
        provider: chosen.id,
        model: reply.model,
        brief: text,
        design,
        tokens: computeTokens(design),
        usage: reply.usage,
      };
    } catch (error) {
      lastError = error;
      messages.push(
        { role: "assistant", content: reply.text },
        { role: "user", content: `That reply was rejected: ${error.message} Reply with a valid JSON object only.` },
      );
      if (attempt === 0) await sleep(150);
    }
  }

  throw Object.assign(new Error(`The model did not return a valid design: ${lastError.message}`), { status: 502 });
}

export { config };

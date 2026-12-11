// Same presets as app.js, so the model output maps directly to the Style Lab UI.
export const PRESETS = [
  { name: "Editorial", paper: "#f4e9d8", ink: "#292018", accent: "#7d5139", font: "Georgia, serif", size: 10, space: 28, weight: 500, inset: 5, radius: 0 },
  { name: "Minimal", paper: "#f9f8f2", ink: "#20221d", accent: "#46573b", font: "Arial, sans-serif", size: 8, space: 21, weight: 700, inset: 0, radius: 0 },
  { name: "Neo-Brutalist", paper: "#e8ed76", ink: "#1e201a", accent: "#36300d", font: "Arial Black, Arial, sans-serif", size: 9, space: 14, weight: 900, inset: 3, radius: 0 },
  { name: "Luxury", paper: "#e8d8ba", ink: "#332919", accent: "#614620", font: "Georgia, serif", size: 9, space: 31, weight: 400, inset: 8, radius: 2 },
  { name: "Dark Cinematic", paper: "#24231f", ink: "#fff3de", accent: "#e8b47d", font: "Georgia, serif", size: 9, space: 28, weight: 500, inset: 0, radius: 0 },
  { name: "Organic", paper: "#dee3cd", ink: "#263328", accent: "#3e5b3e", font: "Georgia, serif", size: 8, space: 25, weight: 600, inset: 5, radius: 14 },
];

export const PRESET_NAMES = PRESETS.map((preset) => preset.name);
const byLowerName = new Map(PRESETS.map((preset) => [preset.name.toLowerCase(), preset.name]));

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Copy of mixColors() from app.js.
function mixColors(first, second, weight) {
  const a = first.slice(1).match(/../g);
  const b = second.slice(1).match(/../g);
  return "#" + a.map((channel, index) =>
    Math.round(parseInt(channel, 16) * weight + parseInt(b[index], 16) * (1 - weight))
      .toString(16)
      .padStart(2, "0"),
  ).join("");
}

export function normalizeDesign(input = {}) {
  const find = (value) => byLowerName.get(String(value ?? "").trim().toLowerCase());

  const base = find(input.base) || "Editorial";
  let blend = find(input.blend);
  if (!blend || blend === base) blend = PRESET_NAMES.find((name) => name !== base);

  const mix = clamp(Math.round(Number(input.mix) || 60), 0, 100);
  const spacing = clamp(Math.round(Number(input.spacing) || 100), 65, 135);
  const accent = /^#[0-9a-f]{6}$/i.test(String(input.accent)) ? String(input.accent).toLowerCase() : null;

  return { base, blend, mix, spacing, accent };
}

export function computeTokens(designInput) {
  const design = normalizeDesign(designInput);
  const a = PRESETS.find((preset) => preset.name === design.base);
  const b = PRESETS.find((preset) => preset.name === design.blend);
  const weight = design.mix / 100;
  const scalar = (property) => a[property] * weight + b[property] * (1 - weight);

  return {
    "--sample-ink": mixColors(a.ink, b.ink, weight),
    "--sample-accent": design.accent ?? mixColors(a.accent, b.accent, weight),
    "--paper": mixColors(a.paper, b.paper, weight),
    "--sample-font": weight >= 0.5 ? a.font : b.font,
    "--sample-size": scalar("size").toFixed(2) + "cqw",
    "--sample-weight": String(Math.round(scalar("weight"))),
    "--sample-gap": ((scalar("space") * design.spacing) / 100).toFixed(1) + "px",
    "--sample-inset": scalar("inset").toFixed(1) + "%",
    "--sample-radius": scalar("radius").toFixed(1) + "px",
  };
}

// Models sometimes wrap JSON in text or fences. Take the first object.
export function parseJsonObject(text) {
  const raw = String(text ?? "").trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("The reply contains no JSON object.");
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new Error("The reply is not valid JSON.");
  }
}

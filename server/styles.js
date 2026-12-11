import { chat } from './providers.js';

export const PROFILES = [
  { name: 'Editorial', paper: '#f4e9d8', ink: '#292018', accent: '#7d5139', font: 'Georgia, serif', size: 10, space: 28, weight: 500, inset: 5, radius: 0 },
  { name: 'Minimal', paper: '#f9f8f2', ink: '#20221d', accent: '#46573b', font: 'Arial, sans-serif', size: 8, space: 21, weight: 700, inset: 0, radius: 0 },
  { name: 'Neo-Brutalist', paper: '#e8ed76', ink: '#1e201a', accent: '#36300d', font: 'Arial Black, Arial, sans-serif', size: 9, space: 14, weight: 900, inset: 3, radius: 0 },
  { name: 'Luxury', paper: '#e8d8ba', ink: '#332919', accent: '#614620', font: 'Georgia, serif', size: 9, space: 31, weight: 400, inset: 8, radius: 2 },
  { name: 'Dark Cinematic', paper: '#24231f', ink: '#fff3de', accent: '#e8b47d', font: 'Georgia, serif', size: 9, space: 28, weight: 500, inset: 0, radius: 0 },
  { name: 'Organic', paper: '#dee3cd', ink: '#263328', accent: '#3e5b3e', font: 'Georgia, serif', size: 8, space: 25, weight: 600, inset: 5, radius: 14 }
];

export const DEFAULT_DESIGN = { base: 0, blend: 1, mix: 60, spacing: 100, accent: null };

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function toIndex(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number < PROFILES.length ? number : fallback;
}

export function normalizeDesign(input = {}) {
  const design = { ...DEFAULT_DESIGN, ...input };
  const base = toIndex(design.base, DEFAULT_DESIGN.base);
  let blend = toIndex(design.blend, DEFAULT_DESIGN.blend);
  if (blend === base) blend = (base + 1) % PROFILES.length;
  const accent = typeof design.accent === 'string' && /^#[0-9a-f]{6}$/i.test(design.accent.trim())
    ? design.accent.trim().toLowerCase()
    : null;
  return {
    base,
    blend,
    mix: clamp(Math.round(Number(design.mix) || DEFAULT_DESIGN.mix), 0, 100),
    spacing: clamp(Math.round(Number(design.spacing) || DEFAULT_DESIGN.spacing), 65, 135),
    accent
  };
}

export function mixColors(first, second, weight) {
  const a = first.slice(1).match(/../g);
  const b = second.slice(1).match(/../g);
  return '#' + a.map((channel, i) =>
    Math.round(parseInt(channel, 16) * weight + parseInt(b[i], 16) * (1 - weight))
      .toString(16)
      .padStart(2, '0')).join('');
}

export function designTokens(input) {
  const design = normalizeDesign(input);
  const a = PROFILES[design.base];
  const b = PROFILES[design.blend];
  const weight = design.mix / 100;
  const scalar = (property) => a[property] * weight + b[property] * (1 - weight);
  const tokens = {
    '--sample-ink': mixColors(a.ink, b.ink, weight),
    '--sample-accent': design.accent ?? mixColors(a.accent, b.accent, weight),
    '--paper': mixColors(a.paper, b.paper, weight),
    '--sample-font': weight >= 0.5 ? a.font : b.font,
    '--sample-size': scalar('size').toFixed(2) + 'cqw',
    '--sample-weight': String(Math.round(scalar('weight'))),
    '--sample-gap': (scalar('space') * design.spacing / 100).toFixed(1) + 'px',
    '--sample-inset': scalar('inset').toFixed(1) + '%',
    '--sample-radius': scalar('radius').toFixed(1) + 'px'
  };
  return { design, tokens, css: tokensToCss(tokens) };
}

export function tokensToCss(tokens) {
  return ':root {\n' + Object.entries(tokens).map(([name, value]) => '  ' + name + ': ' + value + ';').join('\n') + '\n}\n';
}

export function profileSummary() {
  return PROFILES.map((profile, index) => ({
    index,
    name: profile.name,
    paper: profile.paper,
    ink: profile.ink,
    accent: profile.accent,
    font: profile.font,
    mood: {
      Editorial: 'warm magazine typography, calm and literary',
      Minimal: 'light, tight, quiet and modern',
      'Neo-Brutalist': 'loud color, heavy type, hard edges',
      Luxury: 'deep cream, generous spacing, serif elegance',
      'Dark Cinematic': 'dark background, warm light, dramatic contrast',
      Organic: 'soft green, rounded, natural'
    }[profile.name]
  }));
}

function extractJson(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('The model reply has no JSON object.');
  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function designStyle({ prompt, provider, model }) {
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw new Error('prompt is a required non-empty string.');
  }
  const styles = PROFILES.map((profile, index) =>
    index + ' = ' + profile.name + ' (' + profileSummary()[index].mood + ')').join('\n');
  const system = [
    'You are a design director for a website style lab.',
    'You map a request to two existing style presets and blend them.',
    'Allowed presets:',
    styles,
    'Reply with one JSON object only, no markdown, with keys:',
    'base (integer index), blend (integer index, different from base), mix (integer 0-100 = weight of base),',
    'spacing (integer 65-135 = vertical rhythm percent), accent (hex color like "#7d5139", or null to use the preset color),',
    'summary (one short sentence for the user).'
  ].join('\n');

  const reply = await chat({
    provider,
    model,
    temperature: 0.3,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: prompt.trim() }
    ]
  });

  let parsed;
  try {
    parsed = extractJson(reply.text);
  } catch (error) {
    throw new Error('The model did not return a usable design. ' + error.message + ' Raw reply: ' + reply.text.slice(0, 500));
  }

  const result = designTokens(parsed);
  return {
    ...result,
    summary: typeof parsed.summary === 'string' ? parsed.summary.slice(0, 300) : '',
    provider: reply.provider,
    model: reply.model,
    usage: reply.usage
  };
}

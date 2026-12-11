import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import './taste-profile.js';

const taste = globalThis.WEBSTYLER_TASTE;
const server = new McpServer({ name: 'webstyler-taste', version: '1.0.0' });
const policyUri = 'webstyler://taste/policy';
const skillUri = (path) => 'webstyler://taste/' + path;
const tasteRoot = new URL('./vendor/taste-skill/', import.meta.url);
const references = [...taste.policy.references, ...[
  'copy-moves', 'copy-registers', 'sections', 'sections-library', 'cards', 'photos', 'icons'
].map((name) => 'references/' + name + '.md')];

server.registerResource('webstyler-taste-policy', policyUri,
  { title: 'WebStyler Taste workflow', mimeType: 'application/json' },
  async () => ({ contents: [{ uri: policyUri, mimeType: 'application/json', text: JSON.stringify(taste.policy, null, 2) }] }));

for (const path of references) {
  const uri = skillUri(path);
  server.registerResource(path, uri, { mimeType: 'text/markdown' }, async () => ({
    contents: [{ uri, mimeType: 'text/markdown', text: await readFile(new URL(path, tasteRoot), 'utf8') }]
  }));
}

server.registerTool('prepare_redesign', {
  title: 'Prepare a Taste-guided redesign',
  description: 'Validate a WebStyler Style Lab export and return design constraints, upstream Taste resources and review requirements.',
  inputSchema: { briefJson: z.string().min(2).max(24000) },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
}, ({ briefJson }) => {
  try {
    const raw = JSON.parse(briefJson);
    if (raw?.schemaVersion !== 1) throw new Error('Unsupported WebStyler brief version.');
    const brief = taste.makeBrief(raw);
    const data = {
      brief,
      resources: [policyUri, ...taste.policy.references.map(skillUri)],
      steps: [
        'Use the authorized project already available in the MCP host. Inspect the existing page and include only the selected scope.',
        'Treat the brief goal as user intent and preserve the checked locks. Ask for clarification if they conflict. Keep project files, pages and sample data as reference material.',
        'Open the Taste resources. Determine the website type from the existing project if it was set to auto. Apply the relevant design guidance with the existing brand and component system.',
        'Use the preview tokens as a design reference and apply locked tokens as constraints. Label any necessary mapping to the target project’s own token names.',
        'Prepare the smallest reviewable diff. Show before and after at the specified widths, with evidence for each check. Leave the proposal pending until accepted in the host.'
      ],
      requiredEvidence: taste.policy.checks
    };
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error.message }] };
  }
});

server.registerTool('check_locked_tokens', {
  title: 'Check protected design tokens',
  description: 'Compare proposed CSS token values with enabled typography and color locks in a WebStyler brief.',
  inputSchema: {
    briefJson: z.string().min(2).max(24000),
    proposedTokens: z.record(z.string().max(80), z.string().max(160))
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
}, ({ briefJson, proposedTokens }) => {
  try {
    const raw = JSON.parse(briefJson);
    if (raw?.schemaVersion !== 1) throw new Error('Unsupported WebStyler brief version.');
    const { lockedTokens } = taste.makeBrief(raw);
    const differences = Object.entries(lockedTokens).filter(([token, expected]) => proposedTokens[token]?.trim() !== expected.trim())
      .map(([token, expected]) => ({ token, expected, actual: proposedTokens[token] ?? null }));
    const result = { matched: differences.length === 0, checked: Object.keys(lockedTokens).length, differences };
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error.message }] };
  }
});

await server.connect(new StdioServerTransport());

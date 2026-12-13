// Coding backend: the Claude Code CLI harness in print mode.
// WebStyler sends the prompt on standard input and reads one JSON result.
// The model endpoint can be the signed-in Claude Code account, an
// Anthropic-format API, or an OpenAI-format API through provider-bridge.mjs.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { startProviderBridge } from './provider-bridge.mjs';

export const claudeModels = ['sonnet', 'opus', 'haiku'];
const modelName = /^[a-z0-9][a-z0-9._:\/@-]{0,199}$/i;
const notSignedIn = /not logged in|please run \/login|invalid api key|authentication|unauthorized/i;
const limited = /rate limit|usage limit|quota|overloaded/i;
const authProblem = /(?:401|403|unauthorized|authentication|invalid\s+(?:api\s+)?key|permission)/i;

// The npm package installs a shell shim. Windows cannot start a `.cmd` shim
// without a shell, so run its JavaScript entry with the current Node instead.
export function claudeLauncher() {
  const configured = process.env.WEBSTYLER_CLAUDE || process.env.CLAUDE_CODE_PATH || '';
  if (configured) return /\.(?:c|m)?js$/i.test(configured) ? { command: process.execPath, prefix: [configured] } : { command: configured, prefix: [] };
  if (process.platform !== 'win32') return { command: 'claude', prefix: [] };
  const npm = join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'npm');
  const entries = [
    [join(npm, 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js'), process.execPath],
    [join(homedir(), '.local', 'bin', 'claude.exe'), null],
    [join(npm, 'claude.exe'), null]
  ];
  for (const [path, command] of entries) {
    if (!existsSync(path)) continue;
    return command ? { command, prefix: [path] } : { command: path, prefix: [] };
  }
  return { command: 'claude', prefix: [] };
}

function run(args, { input = '', timeout = 300000, env = {}, cwd } = {}) {
  const { command, prefix } = claudeLauncher();
  return new Promise((resolve) => {
    const child = execFile(command, [...prefix, ...args], {
      windowsHide: true, timeout, maxBuffer: 5 * 1024 * 1024, cwd, env: { ...process.env, ...env }
    }, (error, stdout, stderr) => resolve({ error, stdout: String(stdout), stderr: String(stderr) }));
    child.stdin.on('error', () => {});
    child.stdin.end(input, 'utf8');
  });
}

function missing(error) {
  return error?.code === 'ENOENT' || /not found|not recognized/i.test(error?.message ?? '');
}

function failure(run, fallback, { login = false, label = 'Claude Code' } = {}) {
  const text = [run.text, run.stderr].filter(Boolean).join(' ').trim();
  if (missing(run.error)) {
    return new Error('Claude Code was not found. Install it and run claude auth login, or set WEBSTYLER_CLAUDE to the executable.');
  }
  if (run.error?.killed) return new Error('Claude Code did not finish in time. Try a smaller website folder or another model.');
  if (login && notSignedIn.test(text)) return new Error('Claude Code is not signed in. Run claude auth login in your terminal and try again.');
  if (!login && authProblem.test(text)) {
    return new Error(label + ' rejected the API key or the request. Check the API key, base URL and model.');
  }
  if (limited.test(text)) return new Error(label + ' reached its usage limit. Try again when usage resets.');
  return new Error(fallback + (text ? ' ' + text.slice(0, 240) : ''));
}

function readJson(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(trimmed); } catch { /* Try the outermost object below. */ }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(trimmed.slice(start, end + 1)); } catch { return null; }
}

export async function testClaudeCode() {
  const result = await run(['auth', 'status'], { timeout: 20000 });
  let status = null;
  try { status = JSON.parse(result.stdout); } catch { /* Older versions print plain text. */ }
  if (status?.loggedIn === false) throw new Error('Claude Code is not signed in. Run claude auth login in your terminal and try again.');
  if (result.error || notSignedIn.test(result.stdout + result.stderr)) throw failure(result, 'Claude Code is not ready. Check the installation and try again.', { login: true });
  return { label: 'Claude Code', models: claudeModels };
}

// It returns the same shape as the other providers: { summary, files }.
// The flags strip the shell, MCP servers, skills, browser bridge and session
// files. The short system prompt keeps the request small; the design prompt on
// standard input carries the full house standard.
// Do not add --json-schema here: the CLI waits when the user is signed out.
export async function askClaudeCode(prompt, model, effort = 'medium', connection = null) {
  const custom = connection && connection.mode !== 'login';
  const chosen = modelName.test(model ?? '') ? model : (connection?.model || 'sonnet');
  const level = ['low', 'medium', 'high', 'max'].includes(effort) ? effort : 'medium';
  const label = connection?.label || 'Claude Code';
  const system = 'You are an expert frontend designer and engineer. Work only on the user-authorized website. ' +
    'Follow the request exactly. Return only one JSON object of the form {"summary": string, "files": [{"path": string, "content": string}]}. ' +
    'Do not use tools. Do not add other text.';
  const args = ['-p', 'Follow the request on standard input. Reply with one JSON object only. Do not use tools. Do not add other text.',
    '--output-format', 'json', '--model', chosen, '--permission-mode', 'dontAsk',
    '--tools', '', '--strict-mcp-config', '--no-chrome', '--no-session-persistence', '--disable-slash-commands',
    '--system-prompt', system, '--effort', level];
  const env = { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_TELEMETRY: '1' };
  let bridge = null;
  if (custom) {
    args.push('--setting-sources', '');
    env.ANTHROPIC_MODEL = chosen;
    env.MAX_THINKING_TOKENS = '0';
    // A custom endpoint must win over cloud switches inherited from the user's
    // shell. Otherwise Bedrock, Vertex or Foundry can take over the request.
    for (const name of ['CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
      'ANTHROPIC_BEDROCK_BASE_URL', 'ANTHROPIC_VERTEX_BASE_URL', 'ANTHROPIC_FOUNDRY_BASE_URL',
      'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_FOUNDRY_AUTH_TOKEN', 'ANTHROPIC_FOUNDRY_RESOURCE',
      'CLAUDE_CODE_SKIP_FOUNDRY_AUTH']) env[name] = '';
    if (connection.mode === 'anthropic') {
      env.ANTHROPIC_BASE_URL = connection.base;
      if (connection.credential === 'api-key') {
        env.ANTHROPIC_API_KEY = connection.key;
        env.ANTHROPIC_AUTH_TOKEN = '';
      } else {
        env.ANTHROPIC_AUTH_TOKEN = connection.key;
        env.ANTHROPIC_API_KEY = '';
      }
    } else {
      bridge = await startProviderBridge(connection);
      env.ANTHROPIC_BASE_URL = bridge.url;
      env.ANTHROPIC_AUTH_TOKEN = bridge.token;
      env.ANTHROPIC_API_KEY = '';
    }
  }
  const directory = await mkdtemp(join(tmpdir(), 'webstyler-claude-'));
  try {
    const result = await run(args, { input: prompt, timeout: custom ? 600000 : 240000, env, cwd: directory });
    const envelope = readJson(result.stdout);
    const output = {
      ...result,
      text: String(envelope?.result ?? (typeof envelope === 'string' ? envelope : '')),
      isError: Boolean(result.error || envelope?.is_error)
    };
    if (output.isError) throw failure(output, label + ' could not complete the proposal. Check the API key, base URL and model.', { login: !custom, label });
    const proposal = readJson(output.text);
    if (!proposal) throw new Error(label + ' did not return a valid redesign. Check the selected model, then try again.');
    return proposal;
  } finally {
    if (bridge) await bridge.close();
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

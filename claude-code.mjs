// Coding backend: the Claude Code CLI harness in print mode.
// WebStyler sends the prompt on standard input and reads one JSON result.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const claudeModels = ['sonnet', 'opus', 'haiku'];
const modelName = /^[a-z0-9][a-z0-9._:-]{0,199}$/i;
const notSignedIn = /not logged in|please run \/login|invalid api key|authentication|unauthorized/i;
const limited = /rate limit|usage limit|quota|overloaded/i;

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

function run(args, { input = '', timeout = 240000 } = {}) {
  const { command, prefix } = claudeLauncher();
  return new Promise((resolve) => {
    const child = execFile(command, [...prefix, ...args], { windowsHide: true, timeout, maxBuffer: 2000000 },
      (error, stdout, stderr) => resolve({ error, stdout: String(stdout), stderr: String(stderr) }));
    child.stdin.on('error', () => {});
    child.stdin.end(input, 'utf8');
  });
}

function missing(error) {
  return error?.code === 'ENOENT' || /not found|not recognized/i.test(error?.message ?? '');
}

function failure(run, fallback) {
  const text = [run.text, run.stderr].filter(Boolean).join(' ').trim();
  if (missing(run.error)) {
    return new Error('Claude Code was not found. Install it and run claude auth login, or set WEBSTYLER_CLAUDE to the executable.');
  }
  if (run.error?.killed) return new Error('Claude Code did not finish in time. Try a smaller website folder.');
  if (notSignedIn.test(text)) return new Error('Claude Code is not signed in. Run claude auth login in your terminal and try again.');
  if (limited.test(text)) return new Error('Claude Code reached its usage limit. Try again when usage resets.');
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
  if (result.error || notSignedIn.test(result.stdout + result.stderr)) throw failure(result, 'Claude Code is not ready. Check the installation and try again.');
  return { label: 'Claude Code', models: claudeModels };
}

// It returns the same shape as the other providers: { summary, files }.
// The flags strip the shell, MCP servers, skills, browser bridge and session
// files, so startup is short and the model can only answer with the text.
// Do not add --json-schema here: the CLI waits when the user is signed out.
export async function askClaudeCode(prompt, model, effort = 'medium') {
  const chosen = modelName.test(model ?? '') ? model : 'sonnet';
  const level = ['low', 'medium', 'high', 'max'].includes(effort) ? effort : 'medium';
  const instruction = 'Follow the request on standard input. Reply with one JSON object only, in the form ' +
    '{"summary": string, "files": [{"path": string, "content": string}]}. Do not use tools. Do not add other text.';
  const result = await run(['-p', instruction, '--output-format', 'json', '--model', chosen, '--permission-mode', 'dontAsk',
    '--tools', '', '--strict-mcp-config', '--no-chrome', '--no-session-persistence', '--disable-slash-commands',
    '--effort', level], { input: prompt, timeout: 240000 });
  const envelope = readJson(result.stdout);
  const output = {
    ...result,
    text: String(envelope?.result ?? (typeof envelope === 'string' ? envelope : '')),
    isError: Boolean(result.error || envelope?.is_error)
  };
  if (output.isError) throw failure(output, 'Claude Code could not complete the proposal. Check the installation and the selected model.');
  const proposal = readJson(output.text);
  if (!proposal) throw new Error('Claude Code did not return a valid redesign. Check the selected model, then try again.');
  return proposal;
}

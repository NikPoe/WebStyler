#!/usr/bin/env node
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, loadConfig, saveConfig } from './config.js';
import { chat, listProviderStatus, ProviderError } from './providers.js';
import { designStyle, designTokens, profileSummary } from './styles.js';
import { handleRpc } from './rpc.js';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 1_000_000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const BLOCKED = new Set(['data', 'server', 'node_modules', '.git', '.freebuff']);

function send(response, status, body, type = 'application/json; charset=utf-8') {
  response.writeHead(status, {
    'content-type': typeof body === 'string' ? type : 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
    'access-control-allow-headers': 'content-type, accept, mcp-protocol-version'
  });
  response.end(typeof body === 'string' ? body : JSON.stringify(body, null, 2));
}

class BadRequest extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequest('Request body is too large.');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BadRequest('Request body must be valid JSON.');
  }
}

async function api(request, url, response) {
  const route = url.pathname.replace(/\/+$/, '') || '/api';
  const method = request.method;

  if (method === 'OPTIONS') return send(response, 204, '');

  if (route === '/api/health' && method === 'GET') {
    return send(response, 200, { ok: true, service: 'siteforge', time: new Date().toISOString() });
  }

  if (route === '/api/state' && method === 'GET') {
    const config = await loadConfig();
    return send(response, 200, { config, providers: await listProviderStatus() });
  }

  if (route === '/api/providers' && method === 'GET') {
    const config = await loadConfig();
    return send(response, 200, { active: config.provider, providers: await listProviderStatus() });
  }

  if (route === '/api/config' && (method === 'GET' || method === 'PUT' || method === 'POST')) {
    if (method === 'GET') return send(response, 200, await loadConfig());
    const body = await readJson(request);
    const config = await saveConfig({
      provider: body.provider,
      model: body.model,
      models: body.models
    });
    return send(response, 200, { ok: true, config });
  }

  if (route === '/api/styles' && method === 'GET') {
    return send(response, 200, { styles: profileSummary() });
  }

  if (route === '/api/tokens' && (method === 'POST' || method === 'GET')) {
    const body = method === 'GET'
      ? Object.fromEntries(url.searchParams)
      : await readJson(request);
    return send(response, 200, designTokens(body));
  }

  if (route === '/api/chat' && method === 'POST') {
    const body = await readJson(request);
    const result = await chat({
      provider: body.provider,
      model: body.model,
      messages: body.messages,
      temperature: body.temperature
    });
    return send(response, 200, result);
  }

  if (route === '/api/style' && method === 'POST') {
    const body = await readJson(request);
    const result = await designStyle({ prompt: body.prompt, provider: body.provider, model: body.model });
    return send(response, 200, result);
  }

  if (route === '/api/mcp' && method === 'POST') {
    const body = await readJson(request);
    const reply = await handleRpc(body);
    if (!reply) return send(response, 202, '');
    return send(response, 200, reply);
  }

  return send(response, 404, { error: 'No API route for ' + method + ' ' + url.pathname });
}

async function serveStatic(url, response) {
  let filePath = decodeURIComponent(url.pathname);
  if (filePath.endsWith('/')) filePath += 'index.html';
  const target = path.resolve(ROOT, '.' + path.posix.normalize('/' + filePath));
  const relative = path.relative(ROOT, target);

  if (relative.startsWith('..') || path.isAbsolute(relative) || relative.split(path.sep).some((part) => part.startsWith('.') || BLOCKED.has(part))) {
    return send(response, 404, 'Not found.', 'text/plain; charset=utf-8');
  }
  try {
    const file = await readFile(target);
    response.writeHead(200, {
      'content-type': MIME[path.extname(target).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-cache'
    });
    response.end(file);
  } catch {
    send(response, 404, 'Not found.', 'text/plain; charset=utf-8');
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://' + (request.headers.host || 'localhost'));
  try {
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      await api(request, url, response);
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      send(response, 405, { error: 'Method not allowed.' });
      return;
    }
    await serveStatic(url, response);
  } catch (error) {
    const status = error instanceof BadRequest ? 400 : error instanceof ProviderError ? error.status : 500;
    if (status >= 500) console.error('[siteforge]', error);
    if (!response.headersSent) send(response, status, { error: error.message || 'Internal error', ...(error.details ? { details: error.details } : {}) });
    else response.end();
  }
});

server.listen(PORT, HOST, () => {
  const config = loadConfig();
  config.then((value) => {
    console.log('Siteforge backend on http://' + HOST + ':' + PORT);
    console.log('Active provider: ' + value.provider + ' (' + value.models[value.provider] + ')');
    console.log('MCP over HTTP: POST /api/mcp   MCP over stdio: npm run mcp');
  });
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}

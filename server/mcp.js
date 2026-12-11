#!/usr/bin/env node
import { handleRpc } from './rpc.js';

// MCP stdio transport: one JSON-RPC message per line on stdin, replies on stdout.
// Requests run one at a time so replies keep their order, and the process waits
// for in-flight tool calls before it exits.
const keepAlive = setInterval(() => {}, 1 << 30);
let buffer = '';
let queue = Promise.resolve();
let pending = 0;
let ended = false;

function finish() {
  if (!ended || pending > 0) return;
  clearInterval(keepAlive);
  process.exit(0);
}

function reply(message) {
  if (message) process.stdout.write(JSON.stringify(message) + '\n');
}

async function onLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch {
    reply({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  try {
    if (Array.isArray(message)) {
      for (const entry of message) reply(await handleRpc(entry));
      return;
    }
    reply(await handleRpc(message));
  } catch (error) {
    reply({
      jsonrpc: '2.0',
      id: message?.id ?? null,
      error: { code: -32603, message: error.message || 'Internal error' }
    });
  }
}

function enqueue(line) {
  pending += 1;
  queue = queue
    .then(() => onLine(line))
    .catch((error) => console.error('[siteforge mcp]', error))
    .finally(() => {
      pending -= 1;
      finish();
    });
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, index);
    buffer = buffer.slice(index + 1);
    enqueue(line);
  }
});
process.stdin.on('end', () => {
  if (buffer.trim()) enqueue(buffer);
  buffer = '';
  ended = true;
  finish();
});
process.stdout.on('error', () => process.exit(0));

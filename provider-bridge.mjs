// Local Anthropic-to-OpenAI adapter.
//
// Claude Code speaks the Anthropic Messages API. Many model providers speak the
// OpenAI Chat Completions API. This small server listens on 127.0.0.1 only,
// accepts the Claude Code request, translates it, and streams the answer back in
// the Anthropic event format. The API key stays in this process.
import http from 'node:http';
import { randomBytes } from 'node:crypto';

const MAX_BODY = 8 * 1024 * 1024;
const MAX_OUTPUT = 64000;
// The Claude Code process is stopped at 600 s. Stop the upstream request just
// before that, so a slow provider cannot stay open after the run is over.
const UPSTREAM_TIMEOUT = 570000;

export function openAiEndpoint(base) {
  const url = String(base || '').replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(url)) return url;
  if (/\/(?:v\d+(?:beta)?|openai)$/i.test(url)) return url + '/chat/completions';
  return url + '/v1/chat/completions';
}

export function openAiModelsEndpoint(base) {
  let url = String(base || '').replace(/\/+$/, '');
  // A full chat endpoint is also a valid base. Use the same origin and path
  // root, but replace /chat/completions with /models.
  url = url.replace(/\/chat\/completions$/i, '');
  if (/\/models$/i.test(url)) return url;
  if (/\/(?:v\d+(?:beta)?|openai)$/i.test(url)) return url + '/models';
  return url + '/v1/models';
}

function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => typeof part === 'string' ? part : part?.text || '').join('');
}

function systemText(system) {
  if (typeof system === 'string') return system;
  if (!Array.isArray(system)) return '';
  return system.map((part) => typeof part === 'string' ? part : part?.text || '').filter(Boolean).join('\n\n');
}

function messageContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') {
      parts.push({ type: 'text', text: block.text });
    } else if (block.type === 'image' && block.source?.type === 'base64') {
      parts.push({
        type: 'image_url',
        image_url: { url: 'data:' + block.source.media_type + ';base64,' + block.source.data }
      });
    } else if (block.type === 'tool_result') {
      const text = contentText(block.content);
      if (text) parts.push({ type: 'text', text });
    }
  }
  if (!parts.length) return '';
  if (parts.every((part) => part.type === 'text')) return parts.map((part) => part.text).join('\n');
  return parts;
}

function toOpenAI(connection, input) {
  const messages = [];
  const system = systemText(input.system);
  if (system) messages.push({ role: 'system', content: system });
  for (const message of Array.isArray(input.messages) ? input.messages : []) {
    const role = message?.role === 'assistant' ? 'assistant' : 'user';
    const content = messageContent(message?.content);
    if (!content && role === 'assistant') continue;
    messages.push({ role, content: content || '(empty)' });
  }
  const requested = Number(input.max_tokens);
  const maxTokens = Number.isFinite(requested) && requested > 0
    ? Math.min(MAX_OUTPUT, Math.max(256, Math.floor(requested)))
    : 16384;
  return {
    model: connection.model,
    messages,
    max_tokens: maxTokens,
    stream: input.stream !== false
  };
}

function estimateTokens(body) {
  try { return Math.max(1, Math.ceil(JSON.stringify(body).length / 4)); }
  catch { return 1; }
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('The model request is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('The model request is not valid JSON.'), { status: 400 }); }
}

async function upstreamError(response, label) {
  let text = '';
  try { text = (await response.text()).slice(0, 3000); } catch { /* Keep the status only. */ }
  let detail = '';
  try {
    const parsed = JSON.parse(text);
    const raw = parsed.error?.message || parsed.message || parsed.detail || '';
    detail = typeof raw === 'string' ? raw : '';
  } catch { detail = text.replace(/\s+/g, ' ').slice(0, 300); }
  const hint = response.status === 401 || response.status === 403
    ? ' Check the API key and its permissions.'
    : response.status === 404
      ? ' Check the base URL and the model name.'
      : response.status === 429
        ? ' The provider is rate limited. Wait and try again.'
        : '';
  return new Error(label + ' returned HTTP ' + response.status + '.' + hint + (detail ? ' ' + detail.slice(0, 300) : ''));
}

async function openUpstream(connection, payload, signal) {
  const timeout = AbortSignal.timeout(UPSTREAM_TIMEOUT);
  const deadline = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const send = (body) => {
    const headers = { 'content-type': 'application/json' };
    if (connection.key) headers.authorization = 'Bearer ' + connection.key;
    return fetch(openAiEndpoint(connection.base), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: deadline,
      redirect: 'error'
    });
  };
  let response;
  try { response = await send(payload); }
  catch (error) {
    if (error.name === 'TimeoutError') throw new Error(connection.label + ' did not respond in time. Try a smaller website or another model.');
    if (error.name === 'AbortError') throw new Error('The local model request was closed.');
    if (error instanceof TypeError) throw new Error('Could not reach ' + connection.label + '. Check the base URL and the connection.');
    throw error;
  }
  if (response.status === 400 || response.status === 422) {
    const text = await response.text();
    if (/max_completion_tokens/i.test(text) && /max_tokens/i.test(text)) {
      const retry = { ...payload, max_completion_tokens: payload.max_tokens };
      delete retry.max_tokens;
      try { return await send(retry); }
      catch (error) {
        if (error.name === 'TimeoutError') throw new Error(connection.label + ' did not respond in time. Try a smaller website or another model.');
        if (error.name === 'AbortError') throw new Error('The local model request was closed.');
        if (error instanceof TypeError) throw new Error('Could not reach ' + connection.label + '. Check the base URL and the connection.');
        throw error;
      }
    }
    return new Response(text, { status: response.status, headers: response.headers });
  }
  return response;
}

// Claude Code retries a 5xx answer for minutes. A rejected key must reach it as
// 401 or 403, so the run stops at once with the provider's message.
function upstreamFailure(upstream) {
  const auth = upstream.status === 401 || upstream.status === 403;
  return { status: auth ? upstream.status : 502, type: auth ? 'authentication_error' : 'api_error' };
}

function errorJson(response, status, message, type = 'api_error') {
  if (response.headersSent || response.writableEnded) return;
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify({ type: 'error', error: { type, message } }));
}

function sse(response, event, data) {
  if (response.writableEnded || response.destroyed) return;
  response.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n');
}

function messageId() {
  return 'msg_' + randomBytes(12).toString('hex');
}

async function streamUpstream(response, connection, input, signal) {
  const payload = toOpenAI(connection, input);
  let upstream;
  try { upstream = await openUpstream(connection, payload, signal); }
  catch (error) { return errorJson(response, 502, error.message); }
  if (!upstream.ok) {
    const error = await upstreamError(upstream, connection.label);
    const failure = upstreamFailure(upstream);
    return errorJson(response, failure.status, error.message, failure.type);
  }

  response.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no'
  });

  const inputTokens = estimateTokens(input);
  const id = messageId();
  sse(response, 'message_start', {
    type: 'message_start',
    message: {
      id, type: 'message', role: 'assistant', model: connection.model, content: [],
      stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 0 }
    }
  });
  sse(response, 'content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });

  let text = '';
  let finishReason = null;
  let usage = null;
  try {
    const type = upstream.headers.get('content-type') || '';
    if (type.includes('application/json')) {
      const data = await upstream.json();
      const choice = data.choices?.[0];
      text = contentText(choice?.message?.content) || contentText(choice?.delta?.content);
      finishReason = choice?.finish_reason ?? null;
      usage = data.usage ?? null;
      if (text) sse(response, 'content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } });
    } else {
      if (!upstream.body) throw new Error(connection.label + ' returned an empty response.');
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let done = false;
      while (!done) {
        const part = await reader.read();
        if (part.done) break;
        buffer += decoder.decode(part.value, { stream: true });
        while (!done) {
          const boundary = buffer.match(/\r?\n\r?\n/);
          if (!boundary) break;
          const raw = buffer.slice(0, boundary.index);
          buffer = buffer.slice(boundary.index + boundary[0].length);
          for (const line of raw.split(/\r?\n/)) {
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (!data) continue;
            if (data === '[DONE]') { done = true; break; }
            let parsed;
            try { parsed = JSON.parse(data); } catch { continue; }
            if (parsed.error) throw new Error(parsed.error.message || 'The provider returned an error.');
            const choice = parsed.choices?.[0];
            const piece = contentText(choice?.delta?.content) || (typeof choice?.text === 'string' ? choice.text : '');
            if (piece) {
              text += piece;
              sse(response, 'content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: piece } });
            }
            if (choice?.finish_reason) finishReason = choice.finish_reason;
            if (parsed.usage) usage = parsed.usage;
          }
        }
      }
    }
    if (!text.trim()) throw new Error(connection.label + ' returned no text. Choose a model that returns text.');
    sse(response, 'content_block_stop', { type: 'content_block_stop', index: 0 });
    sse(response, 'message_delta', {
      type: 'message_delta',
      delta: { stop_reason: finishReason === 'length' ? 'max_tokens' : 'end_turn', stop_sequence: null },
      usage: {
        input_tokens: usage?.prompt_tokens || inputTokens,
        output_tokens: usage?.completion_tokens || Math.max(1, Math.ceil(text.length / 4))
      }
    });
    sse(response, 'message_stop', { type: 'message_stop' });
  } catch (error) {
    sse(response, 'error', { type: 'error', error: { type: 'api_error', message: error.message } });
  } finally {
    if (!response.writableEnded) response.end();
  }
}

async function jsonUpstream(response, connection, input, signal) {
  const payload = toOpenAI(connection, input);
  payload.stream = false;
  let upstream;
  try { upstream = await openUpstream(connection, payload, signal); }
  catch (error) { return errorJson(response, 502, error.message); }
  if (!upstream.ok) {
    const error = await upstreamError(upstream, connection.label);
    const failure = upstreamFailure(upstream);
    return errorJson(response, failure.status, error.message, failure.type);
  }
  let data;
  try { data = await upstream.json(); }
  catch { return errorJson(response, 502, connection.label + ' did not return valid JSON.'); }
  const choice = data.choices?.[0];
  const text = contentText(choice?.message?.content) || contentText(choice?.delta?.content);
  if (!text.trim()) return errorJson(response, 502, connection.label + ' returned no text. Choose a model that returns text.');
  if (response.headersSent || response.writableEnded) return;
  response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify({
    id: messageId(), type: 'message', role: 'assistant', model: connection.model,
    content: [{ type: 'text', text }],
    stop_reason: choice?.finish_reason === 'length' ? 'max_tokens' : 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: data.usage?.prompt_tokens || estimateTokens(input),
      output_tokens: data.usage?.completion_tokens || Math.max(1, Math.ceil(text.length / 4))
    }
  }));
}

export async function startProviderBridge(connection) {
  if (!connection?.base) throw new Error('Add the provider base URL first.');
  const token = randomBytes(24).toString('hex');
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      const supplied = request.headers.authorization === 'Bearer ' + token || request.headers['x-api-key'] === token;
      if (!supplied) return errorJson(response, 401, 'The local model adapter rejected the request.', 'authentication_error');
      if (request.method === 'GET' && url.pathname === '/v1/models') {
        response.writeHead(200, { 'content-type': 'application/json' });
        return response.end(JSON.stringify({ data: [{ id: connection.model, type: 'model' }] }));
      }
      if (request.method !== 'POST') return errorJson(response, 405, 'Method not allowed.');
      if (url.pathname === '/v1/messages/count_tokens') {
        const body = await readJson(request);
        response.writeHead(200, { 'content-type': 'application/json' });
        return response.end(JSON.stringify({ input_tokens: estimateTokens(body) }));
      }
      if (url.pathname !== '/v1/messages') return errorJson(response, 404, 'Route not found.');
      const aborted = new AbortController();
      response.on('close', () => aborted.abort());
      const body = await readJson(request);
      if (body.stream === false) return await jsonUpstream(response, connection, body, aborted.signal);
      return await streamUpstream(response, connection, body, aborted.signal);
    } catch (error) {
      if (!response.headersSent) errorJson(response, error.status || 502, error.message);
      else if (!response.writableEnded) response.end();
    }
  });
  server.on('clientError', (_error, socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    const onError = (error) => { server.off('listening', onListening); reject(error); };
    const onListening = () => { server.off('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(0, '127.0.0.1');
  });
  const { port } = server.address();
  return {
    url: 'http://127.0.0.1:' + port,
    token,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    }
  };
}

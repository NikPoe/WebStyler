import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { handleCodexEndpoint } from './codex-redesign.mjs';

const host = '127.0.0.1';
const port = 8080;
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/redesign-studio.css', ['redesign-studio.css', 'text/css; charset=utf-8']],
  ['/redesign-studio.js', ['redesign-studio.js', 'text/javascript; charset=utf-8']],
  ['/folder-editor.js', ['folder-editor.js', 'text/javascript; charset=utf-8']],
  ['/model-settings.js', ['model-settings.js', 'text/javascript; charset=utf-8']],
  ['/site-audit.js', ['site-audit.js', 'text/javascript; charset=utf-8']],
  ['/site-scan.js', ['site-scan.js', 'text/javascript; charset=utf-8']],
  ['/zip-writer.js', ['zip-writer.js', 'text/javascript; charset=utf-8']],
  ['/folder-editor.css', ['folder-editor.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/taste-profile.js', ['taste-profile.js', 'text/javascript; charset=utf-8']],
  ['/residence.webp', ['residence.webp', 'image/webp']]
]);

const server = http.createServer(async (request, response) => {
  if (!['localhost:' + port, '127.0.0.1:' + port].includes(request.headers.host)) {
    response.writeHead(403).end('Use localhost');
    return;
  }
  const route = request.url.split('?')[0];
  if (route.startsWith('/api/')) {
    await handleCodexEndpoint(request, response, route);
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const entry = files.get(route);
  if (!entry) {
    response.writeHead(404).end('Not found');
    return;
  }
  const [filename, contentType] = entry;
  try {
    const body = await readFile(new URL(filename, import.meta.url));
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': body.length,
      'Cache-Control': 'no-store'
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(500).end('Unable to read frontend file');
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? 'Port 8080 is already in use.' : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log('WebStyler is ready at http://localhost:' + port));

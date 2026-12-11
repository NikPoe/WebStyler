import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { config } from "./config.js";
import { createMcpServer } from "./mcp.js";
import { askModel, listProviderStatus, suggestDesign } from "./service.js";
import { readSettings, updateSettings } from "./settings.js";

const MAX_BODY_BYTES = 1_000_000;

// The Style Lab page is served from the project root, next to the backend folder.
const FRONTEND_FILES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
  "/residence.webp": ["residence.webp", "image/webp"],
};

function setCors(res) {
  res.setHeader("access-control-allow-origin", config.corsOrigin);
  res.setHeader("access-control-allow-methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type, mcp-session-id, mcp-protocol-version, authorization");
  res.setHeader("access-control-expose-headers", "mcp-session-id");
}

function sendJson(res, status, data) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error("Request body is too large."), { status: 413 });
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}

// Stateless MCP: one server and transport per request. The SDK handles the JSON-RPC.
async function handleMcp(req, res) {
  const body = req.method === "POST" ? await readJson(req) : undefined;
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}

async function handle(req, res) {
  setCors(res);
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const asset = FRONTEND_FILES[url.pathname];
  if (asset && (req.method === "GET" || req.method === "HEAD")) {
    try {
      const data = await readFile(fileURLToPath(new URL(`../../${asset[0]}`, import.meta.url)));
      res.writeHead(200, { "content-type": asset[1], "cache-control": "no-cache" });
      res.end(req.method === "HEAD" ? undefined : data);
    } catch {
      sendJson(res, 404, { error: "Frontend file not found." });
    }
    return;
  }

  if (url.pathname === "/mcp") {
    await handleMcp(req, res);
    return;
  }

  if (url.pathname === "/api/health" && req.method === "GET") {
    sendJson(res, 200, {
      ok: true,
      service: "siteforge-style-lab",
      version: "1.0.0",
      defaultProvider: config.defaultProvider,
    });
    return;
  }

  if (url.pathname === "/api/providers" && req.method === "GET") {
    sendJson(res, 200, await listProviderStatus());
    return;
  }

  if (url.pathname === "/api/settings" && req.method === "GET") {
    sendJson(res, 200, readSettings());
    return;
  }

  if (url.pathname === "/api/settings" && req.method === "PUT") {
    sendJson(res, 200, await updateSettings(await readJson(req)));
    return;
  }

  if (url.pathname === "/api/ask" && req.method === "POST") {
    sendJson(res, 200, await askModel(await readJson(req)));
    return;
  }

  if (url.pathname === "/api/design" && req.method === "POST") {
    sendJson(res, 200, await suggestDesign(await readJson(req)));
    return;
  }

  sendJson(res, 404, { error: "Not found." });
}

export function startHttpServer() {
  const server = createServer((req, res) => {
    const started = Date.now();
    handle(req, res).catch((error) => {
      const status = Number(error?.status) || 500;
      if (!res.headersSent) sendJson(res, status, { error: error instanceof Error ? error.message : String(error) });
      else res.end();
    });
    res.on("finish", () => {
      console.log(`${req.method} ${req.url} ${res.statusCode} ${Date.now() - started}ms`);
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, () => resolve(server));
  });
}

import { fileURLToPath } from "node:url";

// The .env file is optional. Real environment variables always win.
try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  // No .env file. Continue with the process environment.
}

const port = Number(process.env.PORT);

export const config = {
  host: process.env.HOST || "127.0.0.1",
  // PORT=0 from the shell would pick a random port. Use the fixed default instead.
  port: port > 0 ? port : 8787,
  corsOrigin: process.env.CORS_ORIGIN || "*",
  defaultProvider: (process.env.MODEL_PROVIDER || "ollama").toLowerCase(),
  requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS || 120_000),
};

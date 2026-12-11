# Siteforge backend

Backend for the WebStyler Style Lab. It calls a model provider you choose and exposes the same functions over MCP and HTTP.

Providers: **Ollama** (local, no key), **Claude API** (Anthropic), **ChatGPT API** (OpenAI).

## Setup

```bash
cd backend
npm install
cp .env.example .env
```

Edit `.env` and set the key for the providers you use. Ollama needs no key.

## Run

```bash
npm start          # HTTP: http://127.0.0.1:8787
npm run start:stdio  # MCP over stdio, for MCP clients
```

The `.env` file is optional. Real environment variables win over it.

## Choose a provider

You can choose at three levels:

1. Default: `MODEL_PROVIDER` in `.env` (`ollama`, `anthropic` or `openai`).
2. Per call: pass `provider` and `model` to a tool or an HTTP request.
3. Discovery: call `list_providers` first. It shows the configured providers and their model ids.

## MCP tools

| Tool | What it does |
| --- | --- |
| `list_providers` | Providers, keys present, reachability, model ids. |
| `suggest_design` | Brief in, valid Style Lab design and CSS tokens out. |
| `ask_model` | One prompt to the chosen provider. |

MCP endpoint over HTTP: `http://127.0.0.1:8787/mcp` (streamable HTTP, stateless).

MCP client config, for example Claude Desktop or Cursor:

```json
{
  "mcpServers": {
    "siteforge-style-lab": {
      "command": "node",
      "args": ["C:/Users/NJP11/Documents/Programmieren/Hackathon/WebStyler/backend/index.js", "--stdio"],
      "env": {
        "MODEL_PROVIDER": "ollama",
        "ANTHROPIC_API_KEY": "sk-ant-...",
        "OPENAI_API_KEY": "sk-..."
      }
    }
  }
}
```

Use forward slashes in the path, also on Windows. Keep keys in `env`, not in files you commit.

## HTTP API

```bash
curl http://127.0.0.1:8787/api/providers

curl -X POST http://127.0.0.1:8787/api/design \
  -H "content-type: application/json" \
  -d '{"brief":"Architecture studio, calm and editorial","provider":"ollama"}'

curl -X POST http://127.0.0.1:8787/api/ask \
  -H "content-type: application/json" \
  -d '{"prompt":"Name three earthy accent colors.","provider":"ollama"}'

curl -X POST http://127.0.0.1:8787/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Response of `suggest_design`

```json
{
  "provider": "ollama",
  "model": "llama3.2",
  "brief": "...",
  "design": {
    "base": "Editorial",
    "blend": "Organic",
    "mix": 65,
    "spacing": 108,
    "accent": "#7d5139"
  },
  "tokens": {
    "--sample-ink": "#292621",
    "--sample-accent": "#7d5139",
    "--paper": "#e9e6d4",
    "--sample-font": "Georgia, serif",
    "--sample-size": "9.35cqw",
    "--sample-weight": "535",
    "--sample-gap": "30.5px",
    "--sample-inset": "5.0%",
    "--sample-radius": "4.5px"
  }
}
```

The design values match `app.js`. The tokens are the CSS variables the preview uses.

## Notes

- The server binds to `127.0.0.1` by default, so it is local only.
- API keys stay on the server. The browser never sees them.
- CORS is `*` for local development. Set `CORS_ORIGIN` to restrict it.
- Invalid model JSON gets one automatic repair attempt.

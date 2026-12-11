import { config } from "./src/config.js";

if (process.argv.includes("--stdio")) {
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  const { createMcpServer } = await import("./src/mcp.js");
  const server = createMcpServer();
  await server.connect(new StdioServerTransport());
  // stdout is the MCP channel. Write status to stderr only.
  console.error("siteforge-style-lab MCP server ready on stdio");
} else {
  const { startHttpServer } = await import("./src/http.js");
  const server = await startHttpServer();
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  console.log(`siteforge-style-lab backend ready on http://${config.host}:${port}`);
  console.log(`MCP endpoint: http://${config.host}:${port}/mcp`);
  console.log(`Default provider: ${config.defaultProvider}`);

  const stop = () => server.close(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

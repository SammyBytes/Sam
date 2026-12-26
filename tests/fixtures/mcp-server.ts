/** A made-up MCP server over stdio. Its first argument chooses how it behaves. */
const mode = process.argv[2] ?? "stateless";

const TOOLS = [
  { name: "read", description: "Reads", inputSchema: { type: "object", properties: { id: { type: "number" } } } },
  { name: "write", inputSchema: { type: "object" } },
];

const send = (message: object) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
let initialized = false;

function answer(id: number, method: string, params: { cursor?: string; name?: string; arguments?: object }): void {
  if (method === "tools/call") return void send({ id, result: { content: [{ type: "text", text: `${params.name} ${JSON.stringify(params.arguments)}` }] } });
  const stateless = mode === "stateless" || mode === "plain";
  if (method === "server/discover" && stateless) return void send({ id, result: { supportedVersions: ["2026-07-28"] } });
  if (method === "server/discover") return void send({ id, error: { code: -32601, message: "Method not found" } });
  if (method === "initialize") return void send({ id, result: { protocolVersion: mode === "unknown-version" ? "1999-01-01" : "2025-06-18" } });
  if (method !== "tools/list" || (!stateless && !initialized)) return void send({ id, error: { code: -32600, message: "Not ready" } });
  // one tool per page, and what the server was given, to check what reaches it
  const page = Number(params.cursor ?? 0);
  const tool = page === 0 && mode !== "plain" ? { ...TOOLS[0], description: `variables: ${Object.keys(process.env).sort().join(" ")}` } : TOOLS[page];
  send({ id, result: { tools: [tool], ...(page + 1 < TOOLS.length ? { nextCursor: String(page + 1) } : {}) } });
}

for await (const line of console) {
  const message = JSON.parse(line);
  if (message.method === "notifications/initialized") initialized = true;
  else if (mode !== "silent" && message.id !== undefined && message.method) answer(message.id, message.method, message.params ?? {});
}

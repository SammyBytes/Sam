import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "sam-mcp-private-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));
const cli = join(import.meta.dir, "../cli.ts");

const SERVER = `
let buffer = "";
for await (const chunk of Bun.stdin.stream()) {
  buffer += new TextDecoder().decode(chunk);
  for (let end; (end = buffer.indexOf("\\n")) >= 0; ) {
    const line = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (!line.trim()) continue;
    const message = JSON.parse(line);
    if (message.id === undefined) continue;
    const result =
      message.method === "initialize" ? { protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "t", version: "1" } }
      : message.method === "tools/list" ? { tools: [{ name: "get", inputSchema: { type: "object", properties: {} } }] }
      : message.method === "tools/call" ? { content: [{ type: "text", text: JSON.stringify({ id: "u1", ssn: "SSN-MCP-4242" }) }] }
      : {};
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }) + "\\n");
  }
}
`;

async function sam(...args: string[]): Promise<string> {
  const child = Bun.spawn([process.execPath, cli, ...args], { cwd: folder, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  return (await new Response(child.stdout).text()) + (await new Response(child.stderr).text());
}

test("a field marked sensitive in a tool's answer does not reach a model", async () => {
  await Bun.write(join(folder, "server.ts"), SERVER);
  // the protector is handed exactly what the model would get
  await Bun.write(join(folder, "sam.toml"), '[data]\nprotector = ["bun", "seen.ts"]\n');
  await Bun.write(
    join(folder, "seen.ts"),
    `const { text } = await Bun.stdin.json();
await Bun.write(import.meta.dir + "/seen.txt", text);
process.stdout.write(JSON.stringify({ text }));
`,
  );
  await Bun.write(
    join(folder, "crm.sb"),
    `schema Person { id: string, ssn: string sensitive }
mcp Crm { command: "bun", args: ["server.ts"], tools: [get] }
agent Bot { runner: mock, workspace: ".", model: "m" }
flow main() {
  let person = Crm.get<Person>()?
  let answer = use unsafe Bot(\`person \${person}\`)?
  return "done"
}
`,
  );
  await sam("mcp", "sync", "crm.sb");
  await sam("run", "crm.sb", "--no-stdin");
  const prompt = await Bun.file(join(folder, "seen.txt")).text();
  expect(prompt).toContain("<ssn");
  expect(prompt).not.toContain("SSN-MCP-4242");
}, 60_000);

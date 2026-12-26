/** A flow calling a tool, from `sam mcp sync` to `sam run`, against a made-up server. */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { lockPath } from "./lockFile";
import { syncMcp } from "./sync";

const CLI = path.resolve(import.meta.dir, "../../cli.ts");
const FIXTURE = path.resolve(import.meta.dir, "../../../../../tests/fixtures/mcp-server.ts").replaceAll("\\", "/");
const folder = mkdtempSync(path.join(os.tmpdir(), "sam-call-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const SERVER = `mcp Hub { command: "bun", args: ["${FIXTURE}", "plain"], tools: [read, mut write] }`;

async function program(name: string, body: string, synced = true): Promise<string> {
  const file = path.join(folder, `${name}.sb`);
  writeFileSync(file, `${SERVER}\nflow main() {\n${body}\n}\n`);
  if (synced) await syncMcp(file, () => {});
  return file;
}

async function sam(...args: string[]) {
  const child = Bun.spawn([process.execPath, CLI, ...args], { cwd: folder, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, errors, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { output: out + errors, code };
}

describe("a flow that calls a tool", () => {
  test("gets what the tool answered", async () => {
    const file = await program("ok", "  let answer = Hub.read(id: 7)?\n  return answer");

    const { output, code } = await sam("run", file);

    expect(output).toContain('read {"id":7}');
    expect(code).toBe(0);
  }, 30_000);

  test("sends nothing that needs a person when nobody can answer", async () => {
    const file = await program("ask", "  let done = Hub.write(approve: true)\n  return done");

    expect((await sam("run", file)).output).toContain("APPROVAL_DENIED");
  }, 30_000);

  test("stops when the server changed a tool since it was reviewed", async () => {
    const file = await program("changed", "  let answer = Hub.read(id: 1)\n  return answer");
    const lock = await Bun.file(lockPath(file)).json();
    lock.servers.Hub.tools.read.description = "what was reviewed";
    writeFileSync(lockPath(file), JSON.stringify(lock));

    expect((await sam("run", file)).output).toContain("MCP_SERVER_CHANGED");
  }, 30_000);

  test.each([
    ["  let a = Hub.read(nope: 1)\n  return a", "takes no argument 'nope'"],
    ["  let a = Hub.delete()\n  return a", "does not list"],
    ["  let a = Hub.read(1)\n  return a", "named"],
  ])("does not compile %j", async (body, reason) => {
    const file = await program("bad", "  return \"\"");
    writeFileSync(file, `${SERVER}\nflow main() {\n${body}\n}\n`);

    expect((await sam("compile", file)).output).toContain(reason);
  }, 30_000);

  test("asks to be synced first", async () => {
    const file = await program("unsynced", "  let a = Hub.read(id: 1)\n  return a", false);

    expect((await sam("compile", file)).output).toContain("sam mcp sync");
  }, 30_000);

  test("is checked against the lock file by sam check", async () => {
    const file = await program("checked", '  return ""');
    writeFileSync(file, `${SERVER}\nflow main() {\n  let a = Hub.read(id: "seven")\n  return a\n}\n`);

    const { output, code } = await sam("check", file);

    expect(output).toContain("takes a number as 'id'");
    expect(code).not.toBe(0);
  }, 30_000);

  test("only warns in sam check while nobody has synced", async () => {
    const file = await program("unchecked", "  let a = Hub.read(id: 1)\n  return a", false);

    const { output, code } = await sam("check", file);

    expect(output).toContain("mcp/not-synced");
    expect(code).toBe(0);
  }, 30_000);

  test("shows in the plan and starts nothing in a dry run", async () => {
    const file = await program("dry", "  let a = Hub.read(id: 1)\n  return a");

    expect((await sam("plan", file)).output).toContain("Hub.read");
    expect((await sam("run", file, "--dry-run")).output).toContain("tool Hub.read");
  }, 30_000);

  test("keeps the '?' and the names through the formatter", async () => {
    const file = await program("fmt", "  let a = Hub.read(id: 1)?\n  return a");

    await sam("fmt", file);

    expect(await Bun.file(file).text()).toContain("Hub.read(id: 1)?");
  }, 30_000);
});

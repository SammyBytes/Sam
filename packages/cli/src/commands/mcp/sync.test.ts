import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { lockPath } from "./lockFile";
import { syncMcp } from "./sync";

const FIXTURE = path.resolve(import.meta.dir, "../../../../../tests/fixtures/mcp-server.ts").replaceAll("\\", "/");
const folder = mkdtempSync(path.join(os.tmpdir(), "sam-mcp-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

function program(name: string, declaration: string): string {
  const file = path.join(folder, `${name}.sb`);
  writeFileSync(file, `${declaration}\nflow main(task: string) {\n  return task\n}\n`);
  return file;
}

const local = (tools: string) => `mcp Hub { command: "bun", args: ["${FIXTURE}"], tools: [${tools}] }`;

describe("sam mcp sync", () => {
  test("writes the declared tools next to the program", async () => {
    const file = program("good", local("read"));

    await syncMcp(file, () => {});

    const lock = await Bun.file(lockPath(file)).json();
    expect(Object.keys(lock.servers.Hub.tools)).toEqual(["read"]);
  });

  test.each([
    ["missing", local("delete"), "delete"],
    ["none", "", "no mcp server"],
  ])("writes nothing when %s", async (name, declaration, reason) => {
    const file = program(name, declaration);

    await expect(syncMcp(file, () => {})).rejects.toThrow(reason);
    expect(existsSync(lockPath(file))).toBe(false);
  });

  test("does not reach a host the project does not allow", async () => {
    writeFileSync(path.join(folder, "sam.toml"), '[mcp]\nallowed_hosts = ["example.org"]\n');
    const file = program("remote", 'mcp Hub { url: "https://example.com/mcp", tools: [read] }');

    await expect(syncMcp(file, () => {})).rejects.toThrow("allowed_hosts");
    rmSync(path.join(folder, "sam.toml"));
  });
});

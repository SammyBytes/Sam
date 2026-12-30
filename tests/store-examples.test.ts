/** `examples/store`, run for real through the CLI with the mock runner. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLI = join(import.meta.dir, "../packages/cli/src/cli.ts");
let folder: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "sam-store-examples-"));
  cpSync(join(import.meta.dir, "../examples/store"), folder, { recursive: true, filter: (from) => !from.endsWith(".sam") });
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

async function sam(...args: string[]): Promise<string> {
  const child = Bun.spawn([process.execPath, CLI, ...args], {
    cwd: folder,
    env: { ...process.env, STORE_KEY: "an-example-key-long-enough" },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, errors] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  await child.exited;
  return out + errors;
}

const run = (file: string, ...args: string[]) => sam("run", file, ...args, "--no-stdin");

describe("examples/store", () => {
  // the check of the example is a shell command
  test.skipIf(process.platform === "win32")("keeps the history of test runs", async () => {
    expect(await run("ci-history.sb", "main")).toContain("main: 0 of 1 runs failed");
    await Bun.write(join(folder, "broken"), "");
    expect(await run("ci-history.sb", "main")).toContain("main: 1 of 2 runs failed");
  }, 60_000);

  test("handles a ticket once", async () => {
    expect(await run("once.sb", "T-1", "broken export")).toContain("Mock output");
    expect(await run("once.sb", "T-1", "broken export")).toContain("STORE_DUPLICATE");
  }, 60_000);

  test("saves private fields encrypted", async () => {
    await run("members.sb", "M-1", "ada@example.com", "Prefers mornings");
    const file = Buffer.from(await Bun.file(join(folder, ".sam/store/Members.db")).arrayBuffer());
    expect(file.includes("ada@example.com")).toBe(false);
    expect(await sam("store", "show", "members.sb", "Members")).toContain("***");
  }, 60_000);

  test("remembers earlier turns", async () => {
    await run("memory.sb", "one?");
    const second = await run("memory.sb", "two?");
    expect(second).toContain("turn 2:");
    expect(second).toContain("one?");
  }, 60_000);
});

import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("what a template string holds runs once", async () => {
  const folder = mkdtempSync(join(tmpdir(), "sam-template-"));
  try {
    await Bun.write(
      join(folder, "once.sb"),
      `agent Bot { runner: mock, workspace: ".", model: "m" }
flow ask() { return use unsafe Bot("hello") }
flow main() {
  return \`said: \${ask()}\`
}
`,
    );
    // the protector sees every prompt, so it counts the calls
    await Bun.write(join(folder, "sam.toml"), '[data]\nprotector = ["bun", "count.ts"]\n');
    await Bun.write(
      join(folder, "count.ts"),
      `import { appendFileSync } from "node:fs";
const { text } = await Bun.stdin.json();
appendFileSync(import.meta.dir + "/calls.txt", "x");
process.stdout.write(JSON.stringify({ text }));
`,
    );
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "../cli.ts"), "run", "once.sb", "--no-stdin"], { cwd: folder, stdin: "ignore", stdout: "ignore" });
    await child.exited;
    expect(await Bun.file(join(folder, "calls.txt")).text()).toBe("x");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}, 60_000);

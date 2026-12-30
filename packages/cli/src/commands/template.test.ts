import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("what a template string holds runs once", async () => {
  const folder = mkdtempSync(join(tmpdir(), "sam-template-"));
  try {
    await Bun.write(
      join(folder, "once.sb"),
      `schema R { id: string }
store Log { provider: memory, schema: R }
flow main() {
  let said = \`saved: \${Log.append(id: "one")}\`
  let records = Log.count()?
  return records
}
`,
    );
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "../cli.ts"), "run", "once.sb", "--no-stdin"], { cwd: folder, stdin: "ignore", stdout: "pipe" });
    expect((await new Response(child.stdout).text()).trim()).toBe("1");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}, 60_000);

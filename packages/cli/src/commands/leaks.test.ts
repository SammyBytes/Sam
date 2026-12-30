import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "sam-leaks-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

async function run(name: string, source: string): Promise<string> {
  await Bun.write(join(folder, name), source);
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "../cli.ts"), "run", name, "--events-verbose", "--reveal", "--no-stdin"], {
    cwd: folder,
    env: { ...process.env, LEAK_KEY: "a-long-enough-test-key" },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  return (await new Response(child.stdout).text()) + (await new Response(child.stderr).text());
}

const HEAD = `schema M { email: string sensitive }
schema N { text: string }
store People { provider: sqlite, schema: M, keep: 10, encryption_key: env("LEAK_KEY") }
store Notes { provider: sqlite, schema: N, keep: 10 }
`;

test("a private value is not saved where it is not marked", async () => {
  const out = await run(
    "copy.sb",
    `${HEAD}flow main() {
  People.append(email: "alice@example.com")?
  let m = People.latest()?
  let saved = Notes.append(text: \`write to \${m.email}\`)
  return saved
}
`,
  );
  expect(out).toContain("STORE_PRIVATE_VALUE");
}, 60_000);

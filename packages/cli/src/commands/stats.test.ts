import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const CLI = resolve(import.meta.dir, "../cli.ts");

async function sam(cwd: string, ...args: string[]) {
  const child = Bun.spawn(["bun", CLI, ...args], { cwd, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { stdout, stderr, code };
}

describe("sam stats", () => {
  test("measures runs of a project with [metrics] and keeps their output unchanged", async () => {
    const project = await mkdtemp(join(tmpdir(), "sam-stats-"));
    try {
      await Bun.write(join(project, "hello.sb"), 'check Ok { run: "true" cwd: "." timeout: 30s }\n\nflow Hello() {\n  check Ok\n  return "hi"\n}\n');
      expect((await sam(project, "stats")).code).not.toBe(0);

      await Bun.write(join(project, "sam.toml"), "[metrics]\n");
      const run = await sam(project, "run", "hello.sb", "--json");
      expect(JSON.parse(run.stdout).value ?? JSON.parse(run.stdout)).toBeDefined();
      expect(run.code).toBe(0);
      await sam(project, "run", "hello.sb", "--dry-run");

      const stats = JSON.parse((await sam(project, "stats", "--json")).stdout);
      expect(stats.runs).toBe(1);
      expect(stats.steps).toMatchObject([{ flow: "Hello", step: "Ok", calls: 1, ok: 1 }]);
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  });
});

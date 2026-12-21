/**
 * Generates blind test cases for the .sb rewriter from rewrite/SPEC.md. Only the spec text reaches the
 * agents (see rewrite-blind.sb). Costs real money (about 0.6-0.9 USD); replaying the saved cases
 * (`bun test`) costs nothing. Cases whose source sam cannot read are dropped.
 *
 *   bun scripts/blind/studio/generate-rewrite.ts
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { samAst } from "../../../apps/studio/src/domain/rewrite/testing";
import { RewriteCase } from "./rewrite-cases";

const ROOT = resolve(import.meta.dir, "../../..");
const SPEC = join(ROOT, "apps/studio/src/domain/rewrite/SPEC.md");
const OUT = join(ROOT, "scripts/blind/cases/studio-rewrite.json");

const workspace = await mkdtemp(join(tmpdir(), "sam-blind-ws-"));
try {
  const spec = `=== apps/studio/src/domain/rewrite/SPEC.md ===\n${await readFile(SPEC, "utf8")}`;
  const run = Bun.spawn({
    cmd: ["bun", join(ROOT, "packages/cli/src/cli.ts"), "run", join(import.meta.dir, "rewrite-blind.sb"), "--report", "--", spec],
    cwd: ROOT,
    env: { ...process.env, BLIND_WORKSPACE: workspace, BLIND_MODEL: process.env.BLIND_MODEL ?? "sonnet" },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exit] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  process.stderr.write(stderr);
  if (exit !== 0) throw new Error(`generation failed (exit ${exit})`);

  const cases: RewriteCase[] = [];
  let malformed = 0;
  let unreadable = 0;
  for (const raw of (JSON.parse(stdout) as { cases: string[] }[]).flatMap((b) => b.cases)) {
    try {
      const parsed = RewriteCase.parse(JSON.parse(raw));
      try {
        samAst(parsed.source);
        cases.push(parsed);
      } catch {
        unreadable++;
      }
    } catch {
      malformed++;
    }
  }
  if (malformed + unreadable > 0) console.error(`dropped ${malformed} malformed and ${unreadable} unreadable case(s)`);
  await writeFile(OUT, JSON.stringify(cases, null, 2));
  console.error(`saved ${cases.length} case(s) to ${OUT}`);
} finally {
  await rm(workspace, { recursive: true, force: true });
}

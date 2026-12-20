/**
 * Generates blind test cases for the Sam Studio domain from its SPEC.md.
 * Only the spec text reaches the agents (see studio-blind.sb). Costs real money
 * (about 0.5 USD); replaying the saved cases (`bun test`) costs nothing.
 *
 *   bun scripts/blind/studio/generate.ts                 all focus areas, replaces the file
 *   bun scripts/blind/studio/generate.ts --only layoutPlan   only the areas whose name contains it,
 *                                                            added to the saved cases
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Case } from "./cases";

const ROOT = resolve(import.meta.dir, "../../..");
const SPEC = join(ROOT, "apps/studio/src/domain/SPEC.md");
const OUT = join(ROOT, "scripts/blind/cases/studio-domain.json");

const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : undefined;

/** The flow file, narrowed to the focus areas that match `--only` (written next to it, then removed). */
async function flowFile(): Promise<string> {
  const source = await readFile(join(import.meta.dir, "studio-blind.sb"), "utf8");
  if (!only) return join(import.meta.dir, "studio-blind.sb");
  const narrowed = source.replace(/let foci = \[(.*)\]/, (_, list: string) => {
    const kept = (JSON.parse(`[${list}]`) as string[]).filter((f) => f.includes(only));
    return `let foci = ${JSON.stringify(kept)}`;
  });
  const file = join(import.meta.dir, ".studio-blind.partial.sb");
  await writeFile(file, narrowed);
  return file;
}

const workspace = await mkdtemp(join(tmpdir(), "sam-blind-ws-"));
try {
  const spec = `=== apps/studio/src/domain/SPEC.md ===\n${await readFile(SPEC, "utf8")}`;
  const run = Bun.spawn({
    cmd: ["bun", join(ROOT, "packages/cli/src/cli.ts"), "run", await flowFile(), "--report", "--", spec],
    cwd: ROOT,
    env: { ...process.env, BLIND_WORKSPACE: workspace, BLIND_MODEL: process.env.BLIND_MODEL ?? "sonnet" },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exit] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  process.stderr.write(stderr);
  if (exit !== 0) throw new Error(`generation failed (exit ${exit})`);

  const cases: Case[] = [];
  let dropped = 0;
  for (const raw of (JSON.parse(stdout) as { cases: string[] }[]).flatMap((b) => b.cases)) {
    try {
      cases.push(Case.parse(JSON.parse(raw)));
    } catch {
      dropped++;
    }
  }
  if (dropped > 0) console.error(`dropped ${dropped} malformed case(s)`);
  const kept = only && existsSync(OUT) ? (JSON.parse(await readFile(OUT, "utf8")) as Case[]) : [];
  await writeFile(OUT, JSON.stringify([...kept, ...cases], null, 2));
  console.error(`saved ${cases.length} case(s) to ${OUT}`);
} finally {
  await rm(workspace, { recursive: true, force: true });
  await rm(join(import.meta.dir, ".studio-blind.partial.sb"), { force: true });
}

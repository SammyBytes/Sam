// A design second opinion on the interface changes of Sam Studio, before opening a pull request.
// It runs ci/sam/design-review.sb (one Claude call, a few cents) on what differs from the base branch
// in apps/studio/src (.tsx and .css only). The result is a list of suspicions: read it, do not obey it.
//
// Run with `bun run review:design [base]` (default base: origin/main).

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const MAX_CHARS = 24000;
const base = process.argv[2] ?? "origin/main";

const git = (...args: string[]): string => {
  const out = Bun.spawnSync(["git", ...args], { cwd: ROOT });
  if (out.exitCode !== 0) {
    console.error(out.stderr.toString().trim() || `git ${args.join(" ")} failed`);
    process.exit(2);
  }
  return out.stdout.toString();
};

const mergeBase = git("merge-base", "HEAD", base).trim();
const paths = ["--", "apps/studio/src/*.tsx", "apps/studio/src/*.css"];
const diff = git("diff", "--no-color", "-U2", mergeBase, ...paths);
if (!diff.trim()) {
  console.log(`No interface changes against ${base}.`);
  process.exit(0);
}
const input = `Interface changes against ${base}${diff.length > MAX_CHARS ? ` (cut to the first ${MAX_CHARS} characters)` : ""}\n\n${diff.slice(0, MAX_CHARS)}`;

const workspace = mkdtempSync(join(tmpdir(), "sam-design-"));
try {
  const run = Bun.spawn(["bun", "run", "packages/cli/src/cli.ts", "run", "ci/sam/design-review.sb", "--no-stdin", "--", input], {
    cwd: ROOT,
    env: { ...process.env, DESIGN_WORKSPACE: workspace, DESIGN_MODEL: process.env.DESIGN_MODEL ?? "sonnet" },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  if (code !== 0) {
    console.error(stderr.trim() || stdout.trim() || `The review failed (exit ${code}).`);
    process.exit(1);
  }
  try {
    const result = JSON.parse(stdout) as { verdict?: string; findings?: string };
    console.log(`Design review of ${base}...HEAD: ${result.verdict ?? "?"}`);
    for (const part of String(result.findings ?? "").split(" | ")) if (part.trim() && !/^none\.?$/i.test(part.trim())) console.log(`  - ${part.trim()}`);
  } catch {
    console.log(stdout.trim());
  }
} finally {
  rmSync(workspace, { recursive: true, force: true });
}

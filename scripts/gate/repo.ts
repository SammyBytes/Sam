// Git reads, and the disposable copies everything runs in.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDiff } from "./diff";

export function git(dir: string, args: string[]): string {
  const run = Bun.spawnSync(["git", "-c", "core.quotepath=off", ...args], { cwd: dir });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr.toString().trim()}`);
  return run.stdout.toString();
}

export function change(dir: string, base: string, head: string) {
  const headCommit = git(dir, ["rev-parse", "--verify", `${head}^{commit}`]).trim();
  const baseCommit = git(dir, ["merge-base", base, headCommit]).trim();
  const diff = git(dir, ["diff", "-U0", "--no-renames", "--no-color", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/", baseCommit, headCommit]);
  return { base: baseCommit, head: headCommit, files: parseDiff(diff) };
}

/** Copies of the repository at each commit, removed when `work` ends. */
export async function withCopies<T>(dir: string, commits: { base: string; head: string }, work: (copies: { base: string; head: string }) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), "sam-gate-"));
  try {
    const copies = { base: join(root, "base"), head: join(root, "head") };
    for (const side of ["base", "head"] as const) {
      git(dir, ["clone", "--quiet", "--no-checkout", git(dir, ["rev-parse", "--show-toplevel"]).trim(), copies[side]]);
      git(copies[side], ["checkout", "--quiet", "--detach", commits[side]]);
    }
    return await work(copies);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

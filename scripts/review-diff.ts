// A second opinion on the current changes, from another model, before opening a pull request.
// It runs the same review flow as CI (ci/sam/pr-review.sb) on what differs from the base branch,
// committed or not. The result is a list of suspicions, not a verdict: read it, do not obey it.
//
// Run with `bun run review:diff [base]` (default base: origin/main). Needs GROQ_API_KEY in the
// environment (never written anywhere by this script); GROQ_BASE_URL and GROQ_MODEL have defaults.

import { resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const MAX_CHARS = 20000; // the same cap as CI: bigger diffs are cut, and the review says so
const base = process.argv[2] ?? "origin/main";

if (!process.env.GROQ_API_KEY) {
  console.error("GROQ_API_KEY is not set. Put it in the environment of this command, for example:\n  set -a; . /path/to/groq.env; set +a; bun run review:diff");
  process.exit(2);
}

const git = (...args: string[]): string => {
  const out = Bun.spawnSync(["git", ...args], { cwd: ROOT });
  if (out.exitCode !== 0) {
    console.error(out.stderr.toString().trim() || `git ${args.join(" ")} failed`);
    process.exit(2);
  }
  return out.stdout.toString();
};

const mergeBase = git("merge-base", "HEAD", base).trim();
const diff = git("diff", "--no-color", mergeBase);
if (!diff.trim()) {
  console.log(`Nothing differs from ${base}.`);
  process.exit(0);
}
const truncated = diff.length > MAX_CHARS;
const input = [
  `Local changes against ${base}`,
  `Branch: ${git("rev-parse", "--abbrev-ref", "HEAD").trim()}`,
  "",
  "Changed files:",
  git("diff", "--stat", mergeBase),
  ...(truncated ? [`NOTE: the diff was truncated to the first ${MAX_CHARS} characters.`, ""] : []),
  "Diff:",
  diff.slice(0, MAX_CHARS),
].join("\n");

const run = Bun.spawn(["bun", "run", "packages/cli/src/cli.ts", "run", "ci/sam/pr-review.sb", "--no-stdin", "--", input], {
  cwd: ROOT,
  env: {
    ...process.env,
    GROQ_BASE_URL: process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1",
    GROQ_MODEL: process.env.GROQ_MODEL ?? "openai/gpt-oss-20b",
  },
  stdout: "pipe",
  stderr: "pipe",
});
const [stdout, stderr, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
if (code !== 0) {
  console.error(stderr.trim() || stdout.trim() || `The review failed (exit ${code}).`);
  process.exit(1);
}

type Finding = { verdict?: string; risk?: string; finding?: string; suggested_test?: string };
let findings: Finding[];
try {
  const parsed: unknown = JSON.parse(stdout);
  findings = Array.isArray(parsed) ? (parsed as Finding[]) : [parsed as Finding];
} catch {
  console.log(stdout.trim());
  process.exit(0);
}

if (findings.length === 0) {
  console.log("The reviewer returned nothing. That is either no findings or a failed call (a wrong key or model fails quietly): try again before trusting it.");
  process.exit(0);
}

console.log(`Second opinion on ${base}...HEAD${truncated ? " (diff truncated)" : ""} — ${findings.length} chunk(s)\n`);
findings.forEach((f, i) => {
  console.log(`#${i + 1}  ${f.verdict ?? "?"} · risk ${f.risk ?? "?"}`);
  for (const part of String(f.finding ?? "").split(" | ")) if (part.trim() && !/^(none|n\/a)\.?$/i.test(part.trim())) console.log(`  - ${part.trim()}`);
  if (f.suggested_test && !/^(none|n\/a)\.?$/i.test(f.suggested_test.trim())) console.log(`  test: ${f.suggested_test.trim()}`);
  console.log();
});

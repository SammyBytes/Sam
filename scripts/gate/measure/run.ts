// Phase 1 of docs/proposals/gate.md: how much does Gate find, and how much does it leave to read?
// Each merged pull request gets one bug its own test suite does not notice.
//
//   bun scripts/gate/measure/run.ts --dir <folder> <commit>...
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { typescript } from "../adapters/typescript";
import { check, writePromises } from "../gate";
import { flow, samModels } from "../models";
import { change, git } from "../repo";
import { contained } from "../sandbox";
import type { Receipt, TestRun } from "../types";
import { toRead } from "../verdict";
import { failing, place, typechecks, type Bug } from "./bug";

const MAX_USD = 5;
const ROOT = resolve(import.meta.dir, "../../..");

interface Result {
  commit: string;
  title: string;
  bug?: Bug;
  skipped?: string;
  lines: number;
  read: number;
  listed: boolean;
  breaksTest: string[];
  promises: Record<string, number>;
  alerts: string[];
  costUsd: number;
  seconds: number;
}

/** Commits one bug on top of the change that the type checker and the tests let through. */
async function inject(repo: string, commit: string, spent: { usd: number }): Promise<{ head: string; bug: Bug; lines: number[] } | string> {
  const changed = change(repo, `${commit}~1`, commit).files.filter((f) => typescript.handles(f.path) && f.path.startsWith("packages/"));
  git(repo, ["checkout", "-qf", commit]);
  await typescript.prepare(repo, false);
  const before = new Set(await failing(repo));
  const diff = git(repo, ["diff", "-U6", `${commit}~1`, commit, "--", ...changed.map((f) => f.path)]).slice(0, 40_000);
  let request = diff;
  let reason = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    const answer = await flow<Bug>("scripts/gate/measure/bug.sb", request);
    spent.usd += answer.costUsd;
    const bug = answer.value;
    const path = join(repo, bug.file);
    const placed = place(bug, existsSync(path) ? readFileSync(path, "utf8") : "", changed);
    if (typeof placed === "string") reason = placed;
    else {
      await Bun.write(path, placed.source);
      reason = !(await typechecks(repo, bug.file)) ? "it does not type check"
        : (await failing(repo)).some((name) => !before.has(name)) ? "the test suite already catches it" : "";
      if (!reason) {
        git(repo, ["-c", "user.name=gate", "-c", "user.email=gate@localhost", "-c", "commit.gpgsign=false", "commit", "-qm", `bug in ${commit}`, "--", bug.file]);
        return { head: git(repo, ["rev-parse", "HEAD"]).trim(), bug, lines: placed.lines };
      }
      git(repo, ["checkout", "-qf", "--", bug.file]);
    }
    request = `${diff}\n\nYour earlier bug was refused because ${reason}: ${bug.find} -> ${bug.replace}. Make another.`;
  }
  return `no usable bug after 4 tries: ${reason}`;
}

/** Blind tests that fail with the bug and pass without it: what a test really found. */
async function caughtByTests(repo: string, out: string, commit: string, head: string): Promise<string[]> {
  const folder = join(out, "tests");
  if (!existsSync(folder)) return [];
  const root = join(folder, readdirSync(folder)[0]!);
  const files = [...new Bun.Glob("**/gate.blind.test.ts").scanSync({ cwd: root })];
  const runs: TestRun[] = [];
  for (const side of [commit, head]) {
    git(repo, ["checkout", "-qf", side]);
    for (const file of files) await Bun.write(join(repo, file), Bun.file(join(root, file)));
    await typescript.prepare(repo, false);
    runs.push(await typescript.runTests(repo, files, contained));
    for (const file of files) rmSync(join(repo, file), { force: true });
  }
  const [clean, bugged] = runs as [TestRun, TestRun];
  const passed = new Set(clean.results.filter((r) => r.outcome === "pass").map((r) => `${r.file} ${r.fullName}`));
  return bugged.results.filter((r) => r.outcome !== "pass" && r.outcome !== "skipped" && passed.has(`${r.file} ${r.fullName}`)).map((r) => r.name);
}

/** The bug an earlier measurement used, applied again, so that two versions of Gate compare. */
async function again(repo: string, commit: string, bug: Bug): Promise<{ head: string; bug: Bug; lines: number[] } | string> {
  git(repo, ["checkout", "-qf", commit]);
  const changed = change(repo, `${commit}~1`, commit).files;
  const placed = place(bug, readFileSync(join(repo, bug.file), "utf8"), changed);
  if (typeof placed === "string") return placed;
  await Bun.write(join(repo, bug.file), placed.source);
  git(repo, ["-c", "user.name=gate", "-c", "user.email=gate@localhost", "-c", "commit.gpgsign=false", "commit", "-qm", `bug in ${commit}`, "--", bug.file]);
  return { head: git(repo, ["rev-parse", "HEAD"]).trim(), bug, lines: placed.lines };
}

async function measure(commit: string, dir: string, spent: { usd: number }, from?: string): Promise<Result> {
  const started = Date.now();
  const before = spent.usd;
  const title = git(ROOT, ["log", "-1", "--format=%s", commit]).trim();
  const empty = { commit, title, lines: 0, read: 0, listed: false, breaksTest: [], promises: {}, alerts: [] };
  const done = (result: Partial<Result>): Result => ({ ...empty, costUsd: spent.usd - before, seconds: Math.round((Date.now() - started) / 1000), ...result });
  const scratch = await mkdtemp(join(tmpdir(), "sam-gate-measure-"));
  try {
    const repo = join(scratch, "repo");
    git(ROOT, ["clone", "-q", "--no-checkout", git(ROOT, ["rev-parse", "--show-toplevel"]).trim(), repo]);
    const earlier = from ? Bun.file(join(from, `${commit}.json`)) : undefined;
    const known = earlier && await earlier.exists() ? (await earlier.json() as Result).bug : undefined;
    const injected = known ? await again(repo, commit, known) : await inject(repo, commit, spent);
    if (typeof injected === "string") return done({ skipped: injected });
    const out = join(dir, commit);
    const number = title.match(/\(#(\d+)\)$/)?.[1];
    const body = number ? Bun.spawnSync(["gh", "pr", "view", number, "--json", "body", "-q", ".body"], { cwd: ROOT }).stdout.toString() : "";
    const promises = from ? Bun.file(join(from, commit, "promises.md")) : undefined;
    if (promises && await promises.exists()) await Bun.write(join(out, "promises.md"), promises);
    await writePromises(`${title}\n\n${body.split("**Checked")[0]}`, out, samModels);
    const receipt: Receipt = await check({
      repo, out, adapter: typescript, models: samModels, box: contained, base: `${commit}~1`, head: injected.head,
      refactor: title.startsWith("refactor"), log: (line) => console.error(`gate ${commit}: ${line}`),
    });
    spent.usd += receipt.costUsd;
    const read = toRead(receipt.lines);
    const states: Record<string, number> = {};
    for (const p of receipt.promises) states[p.state] = (states[p.state] ?? 0) + 1;
    return done({
      bug: injected.bug,
      lines: receipt.lines.length,
      read: read.length,
      listed: read.some((l) => l.file === injected.bug.file && injected.lines.includes(l.line)),
      breaksTest: await caughtByTests(repo, out, commit, injected.head),
      promises: states,
      alerts: receipt.alerts,
    });
  } catch (error) {
    return done({ skipped: (error as Error).message.slice(-600) });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--from");
  const from = at < 0 ? undefined : resolve(args.splice(at, 2)[1]!);
  const [flag, folder, ...commits] = args;
  if (flag !== "--dir" || !folder || !commits.length) {
    console.error("Usage: bun scripts/gate/measure/run.ts --dir <folder> [--from <folder of an earlier run>] <commit>...");
    process.exit(2);
  }
  const dir = resolve(folder);
  const spent = { usd: 0 };
  for (const commit of commits) {
    const file = join(dir, `${commit}.json`);
    // resumable: a measured commit is not paid for twice
    if (existsSync(file)) {
      spent.usd += (JSON.parse(readFileSync(file, "utf8")) as Result).costUsd;
      continue;
    }
    // one run costs up to about a dollar
    if (spent.usd > MAX_USD - 0.8) {
      console.error(`Stopping at ${spent.usd.toFixed(2)} USD.`);
      break;
    }
    const result = await measure(commit, dir, spent, from);
    await Bun.write(file, JSON.stringify(result, null, 2));
    console.error(`MEASURED ${commit} spent=${spent.usd.toFixed(2)} ${JSON.stringify({ ...result, alerts: result.alerts.length, bug: result.bug?.why })}`);
  }
}

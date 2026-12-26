// The steps of docs/proposals/gate.md, in order.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import type { Adapter } from "./adapters/adapter";
import { linesOf, rangesOf } from "./diff";
import type { Models } from "./models";
import { change, git, withCopies } from "./repo";
import { fixedRules } from "./rules";
import type { Box, ChangedFile, Mutant, Receipt, TestRun } from "./types";
import { byWorry, judgeLines, judgePromises, parsePromises, toRead } from "./verdict";

const MAX_BLIND_FILES = 4;
const CLOSEST_TESTS = 8;
const SABOTAGE_MINUTES = 10;
const EXAMPLE_CHARS = 8000;

export interface GateOptions {
  repo: string;
  base: string;
  head: string;
  /** Where promises, blind tests and the receipt are kept. */
  out: string;
  adapter: Adapter;
  models: Models;
  box: Box;
  refactor?: boolean;
  log?: (line: string) => void;
  /** Time the sabotage may take; files it does not reach stay unchecked. */
  minutes?: number;
}

/** Step 1. Writes promises.md for a person to edit. Never overwrites it. */
export async function writePromises(task: string, out: string, models: Models): Promise<string> {
  const file = join(out, "promises.md");
  if (existsSync(file)) return file;
  const { value, costUsd } = await models.promises(task);
  await Bun.write(file, `# Promises\n\nEdit, add or remove. One per line, starting with "- ".\n\n${value.map((p) => `- ${p.replaceAll("\n", " ")}`).join("\n")}\n`);
  await Bun.write(join(out, "cost.json"), JSON.stringify({ promises: costUsd }));
  return file;
}

/** Sources with behavior to check, and the lines that carry it. */
function codeChanges(files: ChangedFile[], adapter: Adapter, read: (path: string) => string) {
  const code: { file: string; line: number; text: string; statement?: number }[] = [];
  const notChecked: Receipt["notChecked"] = [];
  for (const file of files) {
    if (file.status === "deleted" || adapter.isTest(file.path)) continue;
    const changed = linesOf(file.ranges);
    if (!adapter.handles(file.path)) {
      if (changed.length) notChecked.push({ file: file.path, lines: changed.length });
      continue;
    }
    const source = read(file.path);
    const behavior = adapter.codeLines(source);
    const lines = source.split("\n");
    const starts = adapter.statements(source);
    code.push(...changed.filter((n) => behavior.has(n)).map((line) => ({ file: file.path, line, text: lines[line - 1]!.trim(), statement: starts.get(line) })));
  }
  return { code, notChecked };
}

/** Head and tail of a long file: the imports and helpers, and the newest tests. */
const excerpt = (text: string) =>
  text.length <= EXAMPLE_CHARS ? text : `${text.slice(0, EXAMPLE_CHARS / 3)}\n// …\n${text.slice((-2 * EXAMPLE_CHARS) / 3)}`;

/** How the code was before the change, and the closest test: how to use it without seeing the change. */
async function context(adapter: Adapter, copy: string, source: string): Promise<string> {
  const before = existsSync(join(copy, source))
    ? `${source} as it was before the change:\n\n${excerpt(readFileSync(join(copy, source), "utf8"))}`
    : `${source} is new: there is no earlier version.`;
  const tests = await adapter.relatedTests(copy, [source]);
  const near = tests[0];
  if (!near) return before;
  return `${before}\n\nAn existing test, ${near}:\n\n${excerpt(readFileSync(join(copy, near), "utf8"))}`;
}

const isControl = (name: string) => /^control\b/i.test(name);

/** Step 2. One blind test per changed folder, proven on the base and kept while the promises stay. */
async function blindTests(options: GateOptions, promises: { id: string; text: string }[], sources: string[], baseCopy: string, touched: (source: string) => string[]) {
  const { adapter, models, out, box } = options;
  // one per folder, taking the most worrying source of each
  const folders = new Map<string, string>();
  for (const source of sources) if (!folders.has(adapter.blindTestPath(source))) folders.set(adapter.blindTestPath(source), source);
  const list = promises.map((p) => `${p.id}: ${p.text}`).join("\n");
  const folder = join(out, "tests", Bun.hash(list).toString(36));
  const tests: string[] = [];
  const dropped: string[] = [];
  const base: TestRun = { results: [], unloaded: [] };
  let costUsd = 0;
  for (const [path, source] of [...folders].slice(0, MAX_BLIND_FILES)) {
    const kept = join(folder, path);
    const existed = existsSync(join(baseCopy, source));
    let request = `PROMISES:\n${list}\n\nSave as ${path}, testing ${source}. ${adapter.testGuide}\n\n${touched(source).length ? `The change touched: ${touched(source).join(", ")}. Aim the tests there.\n\n` : ""}${await context(adapter, baseCopy, source)}`;
    let run: TestRun = { results: [], unloaded: [] };
    let sound = false;
    for (let attempt = 0; attempt < 2 && !sound; attempt++) {
      if (attempt > 0 || !existsSync(kept)) {
        options.log?.(`writing blind tests: ${path}`);
        const answer = await models.test(request);
        costUsd += answer.costUsd;
        await Bun.write(kept, answer.value);
      }
      await Bun.write(join(baseCopy, path), Bun.file(kept));
      run = await adapter.runTests(baseCopy, [path], box);
      // old behavior the tests also check must work before the change, or the tests are wrong
      const controls = run.results.filter((r) => isControl(r.name));
      sound = existed ? controls.length > 0 && controls.every((r) => r.outcome === "pass") : run.results.length > 0;
      const errors = [...new Set(controls.flatMap((r) => r.message ? `${r.name}: ${r.message}` : []))].slice(0, 5).join("\n");
      request += `\n\nYour previous file needs control tests that all pass on the code before the change. Fix how it calls the code.\n${errors || "The file did not load."}`;
    }
    if (sound) {
      tests.push(path);
      base.results.push(...run.results);
    } else dropped.push(kept);
  }
  const without = [...folders.keys()].slice(MAX_BLIND_FILES).map((path) => posix.dirname(path));
  return { tests, base, dropped, without, costUsd, folder };
}

/**
 * Step 4, one file at a time so that a failure or the clock costs only that file.
 * The blind tests first; only what survives them meets the closest tests of the repository.
 */
async function sabotage(options: GateOptions, copy: string, code: { file: string; line: number }[], blind: string[], run: TestRun, alerts: string[]) {
  const { adapter, box } = options;
  const deadline = Date.now() + (options.minutes ?? SABOTAGE_MINUTES) * 60_000;
  const ranges = (lines: { file: string; line: number }[]) =>
    rangesOf(lines.map((l) => l.line)).map(([from, to]) => ({ file: lines[0]!.file, from, to }));
  // a test that already fails, or a file that does not load, would "catch" everything
  const usable = blind.filter((file) => !run.unloaded.includes(file) && run.results.some((r) => r.file === file && r.outcome === "pass"));
  const skip = run.results.filter((r) => r.outcome !== "pass" && usable.includes(r.file)).map((r) => r.fullName);
  const first: Mutant[] = [];
  const second: Mutant[] = [];
  const unreached: string[] = [];
  for (const file of byWorry(code)) {
    const lines = code.filter((l) => l.file === file);
    const left = () => deadline - Date.now();
    if (left() <= 0) {
      unreached.push(file);
      continue;
    }
    try {
      options.log?.(`sabotage: ${file}`);
      const mine = usable.length ? await adapter.mutate(copy, { ranges: ranges(lines), tests: usable, skip, timeoutMs: left() }, box) : [];
      first.push(...mine);
      const survivors = usable.length ? mine.filter((m) => m.status === "survived") : lines;
      const tests = (await adapter.relatedTests(copy, [file])).slice(0, CLOSEST_TESTS);
      if (survivors.length && tests.length && left() > 0) second.push(...await adapter.mutate(copy, { ranges: ranges(survivors), tests, skip: [], timeoutMs: left() }, box));
    } catch (error) {
      if (left() <= 0) unreached.push(file);
      else alerts.push(`Sabotage did not run on ${file}: ${(error as Error).message.trim()}`);
    }
  }
  if (unreached.length) alerts.push(`Out of time, sabotage did not reach: ${unreached.join(", ")}`);
  return { first, second };
}

/** Steps 2 to 6, from an accepted promises.md. */
export async function check(options: GateOptions): Promise<Receipt> {
  const { repo, out, adapter, box } = options;
  const promises = parsePromises(readFileSync(join(out, "promises.md"), "utf8"));
  if (!promises.length) throw new Error(`No promise in ${join(out, "promises.md")}: each one is a line starting with "- ".`);
  const commits = change(repo, options.base, options.head);
  const show = (commit: string, path: string) => git(repo, ["show", `${commit}:${path}`]);
  const { code, notChecked } = codeChanges(commits.files, adapter, (path) => show(commits.head, path));
  const alerts = fixedRules(commits.files, adapter, (side, path) => show(commits[side], path));
  const spent = existsSync(join(out, "cost.json")) ? (JSON.parse(readFileSync(join(out, "cost.json"), "utf8")) as { promises: number }).promises : 0;
  const receipt: Receipt = {
    title: `${git(repo, ["log", "-1", "--format=%s", commits.head]).trim()} (${commits.head.slice(0, 7)})`,
    promises: judgePromises(promises, { results: [], unloaded: [] }, { results: [], unloaded: [] }),
    lines: [],
    notChecked,
    alerts,
    costUsd: spent,
  };

  const sources = byWorry(code);
  if (sources.length) {
    await withCopies(repo, commits, async (copies) => {
      options.log?.("installing");
      await adapter.prepare(copies.base, false);
      await adapter.prepare(copies.head, true);
      const touched = (source: string) => adapter.declarationsAt(show(commits.head, source), code.filter((l) => l.file === source).map((l) => l.line));
      const blind = await blindTests(options, promises, sources, copies.base, touched);
      receipt.costUsd += blind.costUsd;
      alerts.push(...blind.without.map((folder) => `No blind test was written for ${folder} (at most ${MAX_BLIND_FILES} per run)`));
      alerts.push(...blind.dropped.map((file) => `A blind test was discarded, it does not work even before the change: ${file}`));
      for (const test of blind.tests) await Bun.write(join(copies.head, test), Bun.file(join(blind.folder, test)));
      options.log?.("blind tests on the head");
      const head = blind.tests.length ? await adapter.runTests(copies.head, blind.tests, box) : { results: [], unloaded: [] };
      receipt.promises = judgePromises(promises, head, blind.base, options.refactor);
      alerts.push(...head.unloaded.map((file) => `A blind test did not load on the head: ${join(blind.folder, file)}`));
      alerts.push(...head.results.filter((r) => r.outcome === "error").map((r) => `A blind test could not run on the head: ${r.name}`));
      const { first, second } = await sabotage(options, copies.head, code, blind.tests, head, alerts);
      receipt.lines = judgeLines(code, first, second);
    });
  }
  await Bun.write(join(out, "receipt.json"), JSON.stringify({ ...receipt, read: toRead(receipt.lines).length }, null, 2));
  return receipt;
}

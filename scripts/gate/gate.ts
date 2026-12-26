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

const MAX_BLIND_FILES = 3;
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
  const code: { file: string; line: number; text: string }[] = [];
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
    code.push(...changed.filter((n) => behavior.has(n)).map((line) => ({ file: file.path, line, text: lines[line - 1]!.trim() })));
  }
  return { code, notChecked };
}

const shared = (a: string, b: string) => {
  const [x, y] = [a.split("/"), b.split("/")];
  const first = x.findIndex((part, i) => part !== y[i]);
  return first < 0 ? x.length : first;
};

/** Head and tail of a long file: the imports and helpers, and the newest tests. */
const excerpt = (text: string) =>
  text.length <= EXAMPLE_CHARS ? text : `${text.slice(0, EXAMPLE_CHARS / 3)}\n// …\n${text.slice((-2 * EXAMPLE_CHARS) / 3)}`;

/** How the code was before the change, and the closest test: how to use it without seeing the change. */
async function context(adapter: Adapter, copy: string, source: string): Promise<string> {
  const before = existsSync(join(copy, source))
    ? `${source} as it was before the change:\n\n${excerpt(readFileSync(join(copy, source), "utf8"))}`
    : `${source} is new: there is no earlier version.`;
  const tests = await adapter.relatedTests(copy, [source]);
  const near = tests.sort((a, b) => shared(b, source) - shared(a, source))[0];
  if (!near) return before;
  return `${before}\n\nAn existing test, ${near}:\n\n${excerpt(readFileSync(join(copy, near), "utf8"))}`;
}

const isControl = (name: string) => /^control\b/i.test(name);

/** Step 2. One blind test per changed folder, proven on the base and kept while the promises stay. */
async function blindTests(options: GateOptions, promises: { id: string; text: string }[], sources: string[], baseCopy: string) {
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
    let request = `PROMISES:\n${list}\n\nSave as ${path}, testing ${source}. ${adapter.testGuide}\n\n${await context(adapter, baseCopy, source)}`;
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

/** Step 4. The blind tests first; only what survives them meets the repository's. */
async function sabotage(options: GateOptions, copy: string, code: { file: string; line: number }[], blind: string[], run: TestRun) {
  const { adapter, box } = options;
  const ranges = (lines: { file: string; line: number }[]) =>
    [...new Set(lines.map((l) => l.file))].flatMap((file) =>
      rangesOf(lines.filter((l) => l.file === file).map((l) => l.line)).map(([from, to]) => ({ file, from, to })));
  // a test that already fails, or a file that does not load, would "catch" everything
  const usable = blind.filter((file) => !run.unloaded.includes(file) && run.results.some((r) => r.file === file && r.outcome === "pass"));
  const skip = run.results.filter((r) => r.outcome !== "pass" && usable.includes(r.file)).map((r) => r.fullName);
  let first: Mutant[] = [];
  if (usable.length) {
    options.log?.("sabotage against the blind tests");
    first = await adapter.mutate(copy, { ranges: ranges(code), tests: usable, skip }, box);
  }
  const left = usable.length ? first.filter((m) => m.status === "survived") : code;
  const repo = await adapter.relatedTests(copy, [...new Set(code.map((l) => l.file))]);
  if (!left.length || !repo.length) return { first, second: [] as Mutant[] };
  options.log?.(`sabotage against ${repo.length} test files of the repository`);
  return { first, second: await adapter.mutate(copy, { ranges: ranges(left), tests: repo, skip: [] }, box) };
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
      const blind = await blindTests(options, promises, sources, copies.base);
      receipt.costUsd += blind.costUsd;
      alerts.push(...blind.without.map((folder) => `No blind test was written for ${folder} (at most ${MAX_BLIND_FILES} per run)`));
      alerts.push(...blind.dropped.map((file) => `A blind test was discarded, it does not work even before the change: ${file}`));
      for (const test of blind.tests) await Bun.write(join(copies.head, test), Bun.file(join(blind.folder, test)));
      options.log?.("blind tests on the head");
      const head = blind.tests.length ? await adapter.runTests(copies.head, blind.tests, box) : { results: [], unloaded: [] };
      receipt.promises = judgePromises(promises, head, blind.base, options.refactor);
      alerts.push(...head.unloaded.map((file) => `A blind test did not load on the head: ${join(blind.folder, file)}`));
      alerts.push(...head.results.filter((r) => r.outcome === "error").map((r) => `A blind test could not run on the head: ${r.name}`));
      try {
        const { first, second } = await sabotage(options, copies.head, code, blind.tests, head);
        receipt.lines = judgeLines(code, first, second);
      } catch (error) {
        alerts.push(`Sabotage did not run, so no line counts as checked: ${(error as Error).message.trim().split("\n").at(-1)}`);
        receipt.lines = judgeLines(code, [], []);
      }
    });
  }
  await Bun.write(join(out, "receipt.json"), JSON.stringify({ ...receipt, read: toRead(receipt.lines).length }, null, 2));
  return receipt;
}

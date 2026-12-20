/**
 * Blind test driver for `sam run --events`.
 *
 * Generation is blind: `blind-tests.sb` gives agents ONLY the text of a SPEC.md
 * and an empty workspace, so the cases come from the specification and not from
 * knowledge of the implementation. This script then runs every generated case
 * against the real CLI and reports which assertions failed.
 *
 *   bun scripts/blind/run.ts [--cases file.json] [--out dir] SPEC.md [SPEC.md...]
 *
 * With `--cases` it skips generation and replays a saved case file (no model
 * is called), which is how regressions found once are kept.
 *
 * A failure means the implementation or the specification is wrong; the driver
 * cannot tell which, so read each one before changing anything.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";

const ROOT = resolve(import.meta.dir, "../..");
const CLI = join(ROOT, "packages/cli/src/cli.ts");
const FLOW = join(import.meta.dir, "blind-tests.sb");

const Check = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("event_types"), equals: z.array(z.string()) }),
  z.object({ kind: z.literal("first_event"), type: z.string() }),
  z.object({ kind: z.literal("last_event"), type: z.string() }),
  z.object({ kind: z.literal("seq_contiguous") }),
  z.object({ kind: z.literal("t_non_decreasing") }),
  z.object({ kind: z.literal("count"), type: z.string(), equals: z.number() }),
  z.object({
    kind: z.literal("field"),
    type: z.string(),
    index: z.number().int().min(0).default(0),
    path: z.string(),
    equals: z.unknown(),
  }),
  z.object({ kind: z.literal("steps_balanced") }),
  z.object({ kind: z.literal("nodes_in_plan") }),
  z.object({ kind: z.literal("stdout_only_json_lines") }),
  z.object({ kind: z.literal("stdout_empty") }),
  z.object({ kind: z.literal("stdout_excludes"), text: z.string() }),
  z.object({ kind: z.literal("stdout_includes"), text: z.string() }),
  z.object({ kind: z.literal("stderr_includes"), text: z.string() }),
  z.object({ kind: z.literal("exit_matches_run_end") }),
]);

const Case = z.object({
  name: z.string(),
  // Models sometimes double-escape the JSON string, delivering a literal `\n`
  // instead of a newline. Repair only when the program has no real newline.
  program: z
    .string()
    .transform((text) => (text.includes("\n") ? text : text.replaceAll("\\n", "\n"))),
  flow_args: z.array(z.string()).default([]),
  flags: z.array(z.string()).default([]),
  expect_exit: z.number().int(),
  /** Why a generated case was corrected during triage. */
  note: z.string().optional(),
  checks: z.array(Check),
});
type Case = z.infer<typeof Case>;
type Check = z.infer<typeof Check>;

interface Run {
  stdout: string;
  stderr: string;
  exit: number;
}

async function sam(args: string[], env: Record<string, string> = {}): Promise<Run> {
  const proc = Bun.spawn({
    cmd: ["bun", "run", CLI, ...args],
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exit] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, exit };
}

/** Generates cases from the specs. Only the spec text reaches the agents. */
async function generate(specs: string[], outDir: string): Promise<Case[]> {
  const text = (
    await Promise.all(
      specs.map(async (file) => `=== ${file} ===\n${await readFile(file, "utf8")}`),
    )
  ).join("\n\n");

  const workspace = await mkdtemp(join(tmpdir(), "sam-blind-ws-"));
  try {
    const run = await sam(["run", FLOW, "--report", "--", text], {
      BLIND_WORKSPACE: workspace,
      BLIND_MODEL: process.env.BLIND_MODEL ?? "sonnet",
    });
    if (run.exit !== 0) {
      throw new Error(`generation failed (exit ${run.exit}):\n${run.stderr}`);
    }
    process.stderr.write(run.stderr);

    const batches = JSON.parse(run.stdout) as Array<{ cases: string[] }>;
    const cases: Case[] = [];
    let dropped = 0;
    for (const raw of batches.flatMap((batch) => batch.cases)) {
      try {
        cases.push(Case.parse(JSON.parse(raw)));
      } catch {
        dropped++;
      }
    }
    if (dropped > 0) console.error(`dropped ${dropped} malformed case(s)`);

    await mkdir(outDir, { recursive: true });
    const file = join(outDir, `cases-${Date.now()}.json`);
    await writeFile(file, JSON.stringify(cases, null, 2));
    console.error(`saved ${cases.length} case(s) to ${file}`);
    return cases;
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

function dig(value: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (acc, key) =>
        acc !== null && typeof acc === "object"
          ? (acc as Record<string, unknown>)[key]
          : undefined,
      value,
    );
}

function planIds(plan: unknown): Set<string> {
  const ids = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (value === null || typeof value !== "object") return;
    for (const [key, inner] of Object.entries(value)) {
      if (key === "id" && typeof inner === "string") ids.add(inner);
      else visit(inner);
    }
  };
  visit(plan);
  return ids;
}

interface Evidence {
  run: Run;
  events: Array<Record<string, unknown>>;
  plan: Set<string>;
}

/** Returns a failure message, or `undefined` when the check holds. */
function evaluate(check: Check, { run, events, plan }: Evidence): string | undefined {
  const types = events.map((event) => event.type);
  switch (check.kind) {
    case "event_types":
      return JSON.stringify(types) === JSON.stringify(check.equals)
        ? undefined
        : `event types were ${JSON.stringify(types)}`;
    case "first_event":
      return types[0] === check.type ? undefined : `first event was ${types[0]}`;
    case "last_event":
      return types.at(-1) === check.type ? undefined : `last event was ${types.at(-1)}`;
    case "seq_contiguous":
      return events.every((event, i) => event.seq === i)
        ? undefined
        : `seq was ${JSON.stringify(events.map((event) => event.seq))}`;
    case "t_non_decreasing":
      return events.every((event, i) => i === 0 || Number(event.t) >= Number(events[i - 1]?.t))
        ? undefined
        : "t decreased";
    case "count": {
      const n = types.filter((type) => type === check.type).length;
      return n === check.equals ? undefined : `${check.type} count was ${n}`;
    }
    case "field": {
      const event = events.filter((e) => e.type === check.type)[check.index];
      const got = dig(event, check.path);
      return JSON.stringify(got) === JSON.stringify(check.equals)
        ? undefined
        : `${check.type}[${check.index}].${check.path} was ${JSON.stringify(got)}`;
    }
    case "steps_balanced": {
      const open = new Map<string, number>();
      for (const event of events) {
        const key = `${event.node}|${event.name}|${event.worker ?? ""}`;
        if (event.type === "step:start") open.set(key, (open.get(key) ?? 0) + 1);
        if (event.type === "step:end") {
          if (!open.get(key)) return `step:end without start for ${key}`;
          open.set(key, (open.get(key) ?? 0) - 1);
        }
      }
      const left = [...open].filter(([, n]) => n > 0);
      return left.length === 0 ? undefined : `unclosed steps: ${left.map(([k]) => k).join(", ")}`;
    }
    case "nodes_in_plan": {
      const missing = events
        .map((event) => event.node)
        .filter((node): node is string => typeof node === "string" && !plan.has(node));
      return missing.length === 0 ? undefined : `nodes not in plan: ${[...new Set(missing)].join(", ")}`;
    }
    case "stdout_only_json_lines": {
      const bad = run.stdout.split("\n").filter((line) => {
        if (line === "") return false;
        try {
          JSON.parse(line);
          return false;
        } catch {
          return true;
        }
      });
      return bad.length === 0 ? undefined : `non-JSON line: ${bad[0]?.slice(0, 80)}`;
    }
    case "stdout_empty":
      return run.stdout === "" ? undefined : `stdout was ${JSON.stringify(run.stdout.slice(0, 80))}`;
    case "stdout_includes":
      return run.stdout.includes(check.text) ? undefined : `stdout lacks ${JSON.stringify(check.text)}`;
    case "stdout_excludes":
      return run.stdout.includes(check.text) ? `stdout contains ${JSON.stringify(check.text)}` : undefined;
    case "stderr_includes":
      return run.stderr.includes(check.text) ? undefined : `stderr lacks ${JSON.stringify(check.text)}`;
    case "exit_matches_run_end": {
      const end = events.findLast((event) => event.type === "run:end");
      return end && end.exit_code === run.exit
        ? undefined
        : `exit ${run.exit} vs run:end ${JSON.stringify(end?.exit_code)}`;
    }
  }
}

async function runCase(testCase: Case): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), "sam-blind-case-"));
  try {
    const file = join(dir, "program.sb");
    await writeFile(file, testCase.program);
    const flags = testCase.flags.flatMap((flag) => flag.split(/\s+/).filter(Boolean));
    const run = await sam(["run", file, ...flags, "--", ...testCase.flow_args]);
    const planRun = await sam(["plan", file, "--full", "--json"]);
    const events: Array<Record<string, unknown>> = [];
    for (const line of run.stdout.split("\n")) {
      try {
        const parsed: unknown = JSON.parse(line);
        if (parsed && typeof parsed === "object") events.push(parsed as Record<string, unknown>);
      } catch {
        /* non-JSON lines are judged by stdout_only_json_lines */
      }
    }
    const evidence: Evidence = {
      run,
      events,
      plan: planRun.exit === 0 ? planIds(JSON.parse(planRun.stdout)) : new Set(),
    };

    const failures: string[] = [];
    if (run.exit !== testCase.expect_exit) {
      failures.push(`exit code was ${run.exit}, expected ${testCase.expect_exit}`);
    }
    for (const check of testCase.checks) {
      const failure = evaluate(check, evidence);
      if (failure) failures.push(`${check.kind}: ${failure}`);
    }
    return failures;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  let casesFile: string | undefined;
  let outDir = join(import.meta.dir, ".out");
  const specs: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === "--cases") casesFile = argv[++i];
    else if (arg === "--out") outDir = resolve(argv[++i] ?? outDir);
    else specs.push(arg);
  }
  if (!casesFile && specs.length === 0) {
    console.error("usage: bun scripts/blind/run.ts [--cases file] SPEC.md...");
    process.exit(2);
  }

  const cases = casesFile
    ? z.array(Case).parse(JSON.parse(await readFile(casesFile, "utf8")))
    : await generate(specs, outDir);

  let failed = 0;
  for (const testCase of cases) {
    const failures = await runCase(testCase);
    if (failures.length === 0) {
      console.log(`PASS ${testCase.name}`);
      continue;
    }
    failed++;
    console.log(`FAIL ${testCase.name}`);
    for (const failure of failures) console.log(`     - ${failure}`);
  }
  console.log(`\n${cases.length - failed}/${cases.length} blind cases passed`);
  process.exit(failed === 0 ? 0 : 1);
}

await main();

import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ExitCode } from "../exitCodes";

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

/** One line of runs.jsonl with a single check step; `ms` tells the runs apart in the averages. */
function line(flow: string, day: number, ms: number, source = "aaa") {
  const step = { kind: "check", name: "Ok", ok: true, duration_ms: ms, retries: 0, verify_retries: 0, usage: null };
  const time = `2026-01-0${day}T00:00:00.000Z`;
  return { v: 1, time, run: `${flow}${day}`, sam: "1.0.0", flow, file: "a.sb", source, ok: true, duration_ms: ms, steps: [step] };
}

async function withRuns(lines: unknown[], body: (project: string) => Promise<void>) {
  const project = await mkdtemp(join(tmpdir(), "sam-stats-"));
  try {
    await Bun.write(join(project, "sam.toml"), "[metrics]\n");
    await Bun.write(join(project, ".sam/metrics/runs.jsonl"), lines.map((item) => `${JSON.stringify(item)}\n`).join(""));
    await body(project);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

async function statsJson(project: string, ...args: string[]) {
  const { stdout, code } = await sam(project, "stats", "--json", ...args);
  expect(code).toBe(ExitCode.Success);
  return JSON.parse(stdout);
}

/** Out of time order: A's two newest take 20ms and 40ms, B's take 200ms and 400ms. */
const history = [line("A", 3, 40), line("B", 1, 100), line("A", 1, 10), line("B", 2, 200), line("A", 2, 20), line("B", 3, 400)];

describe("sam stats --last", () => {
  test("summarizes the n newest runs of each flow and counts them all", async () => {
    await withRuns(history, async (project) => {
      const stats = await statsJson(project, "--last", "2");
      expect(stats.runs).toBe(4);
      expect(stats.steps).toHaveLength(2);
      expect(stats.steps).toMatchObject([
        { flow: "A", calls: 2, avg_ms: 30 },
        { flow: "B", calls: 2, avg_ms: 300 },
      ]);
    });
  });

  test("with --flow, summarizes and counts only that flow", async () => {
    await withRuns(history, async (project) => {
      const stats = await statsJson(project, "--last", "2", "--flow", "A");
      expect(stats.runs).toBe(2);
      expect(stats.steps).toHaveLength(1);
      expect(stats.steps).toMatchObject([{ flow: "A", calls: 2, avg_ms: 30 }]);
    });
  });

  test("with --byVersion, picks the runs before grouping them by version", async () => {
    const lines = [line("A", 1, 10, "old"), line("A", 2, 20, "mid"), line("A", 3, 40, "new")];
    await withRuns(lines, async (project) => {
      const stats = await statsJson(project, "--last", "2", "--byVersion");
      expect(stats.steps.map((row: { version: string }) => row.version)).toEqual(["1.0.0 mid", "1.0.0 new"]);
    });
  });

  test("prints the table of the selected runs only", async () => {
    let expected = "";
    await withRuns([line("A", 3, 40), line("A", 2, 20)], async (project) => {
      expected = (await sam(project, "stats")).stdout;
    });
    await withRuns([line("A", 3, 40), line("A", 1, 10), line("A", 2, 20)], async (project) => {
      const result = await sam(project, "stats", "--last", "2");
      expect(result.code).toBe(ExitCode.Success);
      expect(result.stdout).toBe(expected);
    });
  });

  test.each(["--last=0", "--last=-1", "--last=1.5", "--last=abc", "--last=1e3", "--last=", "--last", "--last 0", "--last -1", "--last 1.5", "--last abc", "--last 1e3"])(
    "rejects `%s` as a usage error",
    async (option) => {
      await withRuns(history, async (project) => {
        const result = await sam(project, "stats", ...option.split(" "));
        expect(result.code).toBe(ExitCode.Usage);
        expect(result.stderr).toContain("--last");
        expect(result.stdout).toBe("");
      });
    },
  );

  test("rejects an empty value given apart", async () => {
    await withRuns(history, async (project) => {
      const result = await sam(project, "stats", "--last", "");
      expect(result.code).toBe(ExitCode.Usage);
      expect(result.stderr).toContain("--last");
      expect(result.stdout).toBe("");
    });
  });
});

describe("sam stats --last at its limits", () => {
  test("takes an n beyond any number of runs as all of them", async () => {
    await withRuns(history, async (project) => {
      expect((await statsJson(project, "--last", "9".repeat(400))).runs).toBe(6);
    });
  });

  test.each(["--last --json", "--last=0x2", "--last=+2"])("rejects `%s`", async (option) => {
    await withRuns(history, async (project) => {
      const result = await sam(project, "stats", ...option.split(" "));
      expect(result.code).toBe(ExitCode.Usage);
      expect(result.stderr).toContain("--last");
      expect(result.stdout).toBe("");
    });
  });
});

describe("sam stats without --last", () => {
  const lines = [line("A", 1, 1000), line("B", 2, 2000)];
  const row = { flow: "A", step: "Ok", model: null, calls: 1, ok: 1, first_try: 1, retries: 0, avg_ms: 1000, tokens: 0, cost_usd: null, unpriced: 0 };

  test("keeps the JSON output, counting every run even with --flow", async () => {
    await withRuns(lines, async (project) => {
      expect(await statsJson(project, "--flow", "A")).toEqual({ runs: 2, steps: [row] });
    });
  });

  test("keeps the table output", async () => {
    await withRuns(lines, async (project) => {
      const { stdout } = await sam(project, "stats");
      expect(stdout.split("\n").map((text) => text.split(/ {2,}/))).toEqual([
        ["flow", "step", "model", "calls", "ok", "first try", "retries", "avg", "tokens", "cost"],
        ["A", "Ok", "-", "1", "100%", "100%", "0", "1.0s", "0", "-"],
        ["B", "Ok", "-", "1", "100%", "100%", "0", "2.0s", "0", "-"],
        [""],
      ]);
    });
  });
});

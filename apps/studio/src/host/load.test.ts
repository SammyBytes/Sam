// Contract test: runs the real `sam` CLI the way the Rust side does and checks that
// what it prints still fits what the app expects.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { layoutPlan } from "../domain/layout";
import { toLoadResult } from "./load";
import type { LoadResult, RawLoad } from "./types";

const ROOT = join(import.meta.dir, "../../../..");
const CLI = join(ROOT, "packages/cli/src/cli.ts");

function sam(args: string[]): { stdout: string; stderr: string; ok: boolean } {
  const run = Bun.spawnSync(["bun", CLI, ...args], { cwd: ROOT });
  return { stdout: run.stdout.toString(), stderr: run.stderr.toString().trim(), ok: run.exitCode === 0 };
}

/** Same two calls as `load_flow` in src-tauri. */
function load(path: string, flow?: string): LoadResult {
  const check = sam(["check", path, "--json"]);
  const plan = sam(["plan", path, "--json", "--full", ...(flow ? ["--flow", flow] : [])]);
  const raw: RawLoad = {
    check: check.stdout || null,
    plan: plan.ok ? plan.stdout : null,
    planError: plan.ok ? null : plan.stderr,
  };
  return toLoadResult(path, raw);
}

function source(text: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "studio-")), "t.sb");
  writeFileSync(path, text);
  return path;
}

describe("sam output", () => {
  test("a syntax error gives a diagnostic and no plan", () => {
    const result = load(source("flow X( {\n"));
    expect(result.diagnostics[0]).toMatchObject({ severity: "error", line: 1 });
    expect(result.outcome.ok).toBe(false);
  });

  test("several public flows are listed so the user can choose", () => {
    const path = source("flow A() { return 1 }\nflow B() { return 2 }\n");
    const first = load(path);
    expect(first.outcome).toMatchObject({ ok: false, flows: ["A", "B"] });
    expect(load(path, "B").outcome).toMatchObject({ ok: true });
  });

  test("a valid flow without calls plans to an empty graph", () => {
    const result = load(source("flow X() { return 1 }\n"));
    expect(result.outcome.ok).toBe(true);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("every example flow", () => {
  const examples = readdirSync(join(ROOT, "examples")).filter((f) => f.endsWith(".sb"));
  test.each(examples)("%s loads and lays out into a consistent graph", (file) => {
    const path = join(ROOT, "examples", file);
    let result = load(path);
    if (!result.outcome.ok) result = load(path, result.outcome.flows[0]);
    if (!result.outcome.ok) {
      // A file with schemas and agents but no flow has nothing to draw: sam says so.
      expect(result.outcome.message).toContain("No executable public flow");
      return;
    }
    const graph = layoutPlan(result.outcome.plan);
    const ids = new Set(graph.nodes.map((n) => n.id));
    expect(ids.size).toBe(graph.nodes.length);
    expect(graph.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true);
    expect(graph.groups.every((g) => ids.has(g.id) && g.members.every((m) => ids.has(m)))).toBe(true);
    const cells = graph.nodes.map((n) => `${n.col},${n.row}`);
    expect(new Set(cells).size).toBe(cells.length);
  });
});

// Replays the blind cases in scripts/blind/cases/studio-domain.json against the
// real domain code. No model is called. Regenerate with generate.ts only when
// apps/studio/src/domain/SPEC.md changes.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { brandOf } from "../../../apps/studio/src/domain/brand";
import { parseDiagnostics } from "../../../apps/studio/src/domain/diagnostics";
import { layoutPlan, type Graph } from "../../../apps/studio/src/domain/layout";
import { flowsFromAmbiguity, parsePlan, type Plan } from "../../../apps/studio/src/domain/plan";
import { Case, type LayoutCheck } from "./cases";

const FILE = join(import.meta.dir, "../cases/studio-domain.json");
const cases: Case[] = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as unknown[]).map((c) => Case.parse(c)) : [];

function runCheck(graph: Graph, check: LayoutCheck): void {
  const node = (id: string) => graph.nodes.find((n) => n.id === id);
  switch (check.kind) {
    case "node": expect([node(check.id)?.col, node(check.id)?.row]).toEqual([check.col, check.row]); break;
    case "title": expect(node(check.id)?.title).toBe(check.equals); break;
    case "detail": expect(node(check.id)?.detail ?? null).toBe(check.equals); break;
    case "brand": expect(node(check.id)?.brand ?? null).toBe(check.equals); break;
    case "edge": {
      const found = graph.edges.filter((e) => e.source === check.source && e.target === check.target);
      expect(found.length).toBeGreaterThan(0);
      if (check.label !== undefined) expect(found[0]?.label).toBe(check.label);
      break;
    }
    case "no_edge": expect(graph.edges.some((e) => e.source === check.source && e.target === check.target)).toBe(false); break;
    case "node_count": expect(graph.nodes).toHaveLength(check.equals); break;
    case "edge_count": expect(graph.edges).toHaveLength(check.equals); break;
    case "unique_cells": {
      const cells = graph.nodes.map((n) => `${n.col},${n.row}`);
      expect(new Set(cells).size).toBe(cells.length);
      break;
    }
    case "unique_ids": expect(new Set(graph.nodes.map((n) => n.id)).size).toBe(graph.nodes.length); break;
    case "edges_valid": {
      const ids = new Set(graph.nodes.map((n) => n.id));
      expect(graph.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true);
      break;
    }
  }
}

function run(c: Case): void {
  switch (c.fn) {
    case "brandOf": expect(brandOf(c.input)).toBe(c.expect); break;
    case "flowsFromAmbiguity": expect(flowsFromAmbiguity(c.input)).toEqual(c.expect); break;
    case "parseDiagnostics":
      if (c.expect === "throws") expect(() => parseDiagnostics(c.input)).toThrow();
      else expect(parseDiagnostics(c.input).map(({ severity, line, column }) => ({ severity, line, column }))).toEqual(c.expect);
      break;
    case "parsePlan":
      if (c.expect === "throws") expect(() => parsePlan(c.input)).toThrow();
      else {
        const plan = parsePlan(c.input);
        if (c.expect_kinds) expect(plan.steps.map((s) => s.kind)).toEqual(c.expect_kinds);
      }
      break;
    case "layoutPlan": {
      const graph = layoutPlan(c.input as Plan);
      for (const check of c.checks) runCheck(graph, check);
      break;
    }
  }
}

describe("studio domain, blind cases", () => {
  test.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => run(c));
  if (cases.length === 0) test.skip("no cases generated yet", () => {});
});

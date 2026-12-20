import { brandOf, type Brand } from "./brand";
import type { ForStep, LoopStep, Plan, Step } from "./plan";

export type NodeKind = "start" | Step["kind"];

/** A card on a grid: `col` runs left to right with the flow, `row` separates parallel paths. */
export type GraphNode = {
  id: string;
  kind: NodeKind;
  title: string;
  detail?: string;
  brand?: Brand;
  col: number;
  row: number;
};
export type GraphEdge = { id: string; source: string; target: string; label?: string };
/**
 * A `loop` or `for` and everything inside its body, to be drawn as one frame.
 * `members` are the body's cards (nested bodies included); the loop card itself is `id`.
 * The body is drawn as repeating: an arrow returns from each of `ends` to `id`.
 * `level` is 0 for a loop with no loop inside it, else one more than its deepest inner loop.
 */
export type GraphGroup = {
  id: string;
  kind: "loop" | "for";
  members: string[];
  /** Cards where one pass of the body can end: a return arrow goes from each back to `id`. */
  ends: string[];
  level: number;
};
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[]; groups: GraphGroup[] };

type Link = { id: string; label?: string };
type Placed = { col: number; ends: string[]; rows: number };

/** Lays a plan out on a grid: a start card, then steps left to right, branches as stacked lanes. */
export function layoutPlan(plan: Plan): Graph {
  const graph: Graph = { nodes: [{ id: "start", kind: "start", title: plan.flow, col: 0, row: 0 }], edges: [], groups: [] };
  sequence(plan.steps, 1, 0, [{ id: "start" }], graph);
  return graph;
}

function link(graph: Graph, from: Link[], target: string): void {
  for (const { id, label } of from) {
    const edgeId = `${id}->${target}`;
    if (!graph.edges.some((e) => e.id === edgeId)) graph.edges.push({ id: edgeId, source: id, target, label });
  }
}

function sequence(steps: Step[], col: number, row: number, from: Link[], graph: Graph): Placed {
  let incoming = from;
  let rows = 0;
  let next = col;
  for (const step of steps) {
    const placed = placeStep(step, next, row, incoming, graph);
    incoming = placed.ends.map((id) => ({ id }));
    next = placed.col;
    rows = Math.max(rows, placed.rows);
  }
  return { col: next, ends: incoming.map((l) => l.id), rows };
}

function describe(step: Step): Pick<GraphNode, "title" | "detail"> {
  switch (step.kind) {
    case "agent": return { title: step.agent, detail: step.model ?? step.runner ?? step.provider };
    case "check": return { title: step.name, detail: step.command };
    case "branch": return { title: "If", detail: step.condition };
    case "loop": return { title: "Loop", detail: `up to ${step.maxRounds} rounds` };
    case "for":
      return { title: "For each", detail: `${step.iterator} in ${step.iterable}${step.parallel ? " (parallel)" : ""}` };
  }
}

function placeStep(step: Step, col: number, row: number, from: Link[], graph: Graph): Placed {
  graph.nodes.push({
    id: step.id, kind: step.kind, col, row, ...describe(step),
    ...(step.kind === "agent" ? { brand: brandOf(step) } : {}),
  });
  link(graph, from, step.id);
  const self: Link = { id: step.id };
  switch (step.kind) {
    case "agent":
    case "check":
      return { col: col + 1, ends: [step.id], rows: 1 };
    case "branch": {
      const yes = sequence(step.then, col + 1, row, [{ ...self, label: "then" }], graph);
      const no = sequence(step.else, col + 1, row + Math.max(yes.rows, 1), [{ ...self, label: "else" }], graph);
      return {
        col: Math.max(col + 1, yes.col, no.col),
        ends: [...(step.then.length ? yes.ends : [step.id]), ...(step.else.length ? no.ends : [step.id])],
        rows: Math.max(yes.rows, 1) + no.rows,
      };
    }
    case "loop":
    case "for": {
      const label = step.kind === "for" ? "each" : "repeat";
      const first = { node: graph.nodes.length, group: graph.groups.length };
      const body = sequence(step.body, col + 1, row, [{ ...self, label }], graph);
      addGroup(step, first, body.ends, graph);
      return {
        col: Math.max(col + 1, body.col),
        ends: step.body.length ? [step.id, ...body.ends] : [step.id],
        rows: Math.max(1, body.rows),
      };
    }
  }
}

/** Records the cards and inner groups created since `first` as the group of loop `step`. */
function addGroup(step: LoopStep | ForStep, first: { node: number; group: number }, ends: string[], graph: Graph): void {
  const members = graph.nodes.slice(first.node).map((n) => n.id);
  if (members.length === 0) return;
  const inner = graph.groups.slice(first.group);
  const level = inner.length ? 1 + Math.max(...inner.map((g) => g.level)) : 0;
  graph.groups.push({ id: step.id, kind: step.kind, members, ends, level });
}

import { brandOf, type Brand } from "./brand";
import type { ForStep, LoopStep, Plan, Step } from "./plan";

/** A `slot` is an empty place where a step can be added (only drawn while editing); its id is `<card id>#then`, `#else` or `#body`. */
export type NodeKind = "start" | "slot" | Step["kind"];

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
/** A decision has two outputs: the one for true (`then`) and the one for false (`else`). */
export type Out = "then" | "else";
/** `out` says which output of a decision a plain line leaves from, when that side has no steps of its own. */
export type GraphEdge = { id: string; source: string; target: string; label?: string; out?: Out };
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

type Link = { id: string; label?: string; out?: Out };
/** Whether a card id is a slot (an empty place for a step) and not a step. */
export const isSlot = (id: string): boolean => id.includes("#");

/** The graphs being built with slot cards for empty branches and bodies. */
const withSlots = new WeakSet<Graph>();
type Placed = { col: number; ends: Link[]; rows: number };

/** Lays a plan out on a grid: a start card, then steps left to right, branches as stacked lanes. */
export function layoutPlan(plan: Plan, options: { slots?: boolean } = {}): Graph {
  const graph: Graph = { nodes: [{ id: "start", kind: "start", title: plan.flow, col: 0, row: 0 }], edges: [], groups: [] };
  if (options.slots) withSlots.add(graph);
  sequence(plan.steps, 1, 0, [{ id: "start" }], graph);
  return graph;
}

function link(graph: Graph, from: Link[], target: string): void {
  for (const { id, label, out } of from) {
    const edgeId = `${id}->${target}`;
    if (!graph.edges.some((e) => e.id === edgeId)) graph.edges.push({ id: edgeId, source: id, target, label, ...(out ? { out } : {}) });
  }
}

function sequence(steps: Step[], col: number, row: number, from: Link[], graph: Graph): Placed {
  let incoming = from;
  let rows = 0;
  let next = col;
  for (const step of steps) {
    const placed = placeStep(step, next, row, incoming, graph);
    incoming = placed.ends;
    next = placed.col;
    rows = Math.max(rows, placed.rows);
  }
  return { col: next, ends: incoming.map(({ id, out }) => ({ id, out })), rows };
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

/** The steps of one branch or body; when it is empty and slots are on, a slot card stands in it. */
function lane(owner: Step, key: "then" | "else" | "body", steps: Step[], col: number, row: number, graph: Graph, label: string = key): Placed {
  if (steps.length > 0 || !withSlots.has(graph)) return sequence(steps, col, row, [{ id: owner.id, label }], graph);
  const id = `${owner.id}#${key}`;
  graph.nodes.push({ id, kind: "slot", title: "Add a step", detail: key === "then" ? "when true" : key === "else" ? "otherwise" : owner.kind === "for" ? "for each item" : "each round", col, row });
  link(graph, [{ id: owner.id, label }], id);
  return { col: col + 1, ends: [{ id: owner.id, ...(key === "body" ? {} : { out: key }) }], rows: 1 };
}

function placeStep(step: Step, col: number, row: number, from: Link[], graph: Graph): Placed {
  graph.nodes.push({
    id: step.id, kind: step.kind, col, row, ...describe(step),
    ...(step.kind === "agent" ? { brand: brandOf(step) } : {}),
  });
  link(graph, from, step.id);
  switch (step.kind) {
    case "agent":
    case "check":
      return { col: col + 1, ends: [{ id: step.id }], rows: 1 };
    case "branch": {
      const yes = lane(step, "then", step.then, col + 1, row, graph);
      const no = lane(step, "else", step.else, col + 1, row + Math.max(yes.rows, 1), graph);
      return {
        col: Math.max(col + 1, yes.col, no.col),
        // A side with no steps goes straight on, from that side's output.
        ends: [...(step.then.length ? yes.ends : [{ id: step.id, out: "then" as const }]), ...(step.else.length ? no.ends : [{ id: step.id, out: "else" as const }])],
        rows: Math.max(yes.rows, 1) + no.rows,
      };
    }
    case "loop":
    case "for": {
      const label = step.kind === "for" ? "each" : "repeat";
      const first = { node: graph.nodes.length, group: graph.groups.length };
      const body = lane(step, "body", step.body, col + 1, row, graph, label);
      addGroup(step, first, step.body.length ? body.ends.map((end) => end.id) : [], graph);
      return {
        col: Math.max(col + 1, body.col),
        ends: step.body.length ? [{ id: step.id }, ...body.ends] : [{ id: step.id }],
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

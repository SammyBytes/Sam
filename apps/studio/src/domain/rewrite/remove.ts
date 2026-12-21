// Remove a step from a flow: its lines go, and nothing else is touched. A decision, loop or for-each can also be removed
// while keeping the steps inside it ("unwrap"). `describeRemoval` says what would be lost, so the person can be asked first.

import { type Edit, type Span, RewriteError, indentUnit, lineEnding, offsets } from "./edit";
import { blocksOf, positionOf, type Statement } from "./statements";

type Node = { type: string; span: Span; name?: string; params?: { name: string }[]; [key: string]: unknown };
type Ast = { body: Node[] };

const STEPS = new Set(["UseExpression", "CheckExpression", "IfStatement", "ForStatement", "LoopExpression"]);
const within = (s: Node, pos: { line: number; column: number }) =>
  (s.span.start.line < pos.line || (s.span.start.line === pos.line && s.span.start.column <= pos.column)) &&
  (pos.line < s.span.end.line || (pos.line === s.span.end.line && pos.column <= s.span.end.column));

export type Removal = {
  /** The name the step's result goes by, when it has one. */
  name: string | null;
  /** How many other steps are inside it (a decision's, loop's or for-each's). */
  inside: number;
  /** How many times later lines mention its result. */
  uses: number;
  /** Whether it can be removed while keeping the steps inside. */
  canKeep: boolean;
};

function find(ast: Ast, flowName: string, id: string): { flow: Node; target: Node } {
  const flow = ast.body.find((n) => n.type === "FlowDeclaration" && n.name === flowName);
  const pos = positionOf(id);
  if (!flow || !pos) throw new RewriteError("Cannot find that step in the file any more.");
  let target: Node | undefined;
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      if (node.length > 0 && node.every((n) => typeof n === "object" && n !== null && /Statement$/.test((n as Node).type ?? ""))) {
        const hit = (node as Node[]).find((s) => within(s, pos));
        if (hit) target = hit;
      }
      return node.forEach(walk);
    }
    if (typeof node === "object" && node !== null) Object.values(node).forEach(walk);
  };
  walk(flow.body);
  if (!target) throw new RewriteError("Cannot find that step in the file any more.");
  return { flow, target };
}

/** The lines the statement owns, as a range, or an error when it shares its lines with other code. */
function lineRange(source: string, target: Node): { from: number; to: number } {
  const at = offsets(source);
  const start = at(target.span.start);
  const from = source.lastIndexOf("\n", start - 1) + 1;
  const end = at(target.span.end);
  const nl = source.indexOf("\n", end);
  const lineEnd = nl < 0 ? source.length : nl;
  if (source.slice(from, start).trim() !== "" || source.slice(end, lineEnd).replace(/\/\/.*$/, "").trim() !== "") {
    throw new RewriteError("That step shares its line with other code, so it cannot be removed on its own.");
  }
  return { from, to: nl < 0 ? source.length : nl + 1 };
}

/** The statement that holds the step when it is a decision, loop or for-each (for the block structure), if any. */
function container(target: Node): Statement | null {
  const inner = target.type === "LetStatement" ? (target.value as Node | undefined) : target;
  return inner && ["IfStatement", "ForStatement", "LoopExpression"].includes(inner.type) ? (inner as Statement) : null;
}

export function describeRemoval(source: string, ast: Ast, flowName: string, id: string): Removal {
  const { flow, target } = find(ast, flowName, id);
  let steps = 0;
  const count = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(count);
    if (typeof node !== "object" || node === null) return;
    if (STEPS.has((node as Node).type)) steps++;
    Object.values(node).forEach(count);
  };
  count(target);
  const name = target.type === "LetStatement" && typeof target.name === "string" ? target.name : null;
  const after = offsets(source)(target.span.end);
  const rest = source.slice(after, offsets(source)(flow.span.end));
  const uses = name ? (rest.match(new RegExp(`\\b${name}\\b`, "g")) ?? []).length : 0;
  const inner = container(target);
  let canKeep = false;
  if (inner) {
    const blocks = blocksOf(source, inner);
    const body = inner.type === "IfStatement" ? blocks : blocks.slice(-1);
    const at = offsets(source);
    const block = body[0];
    // Only a block whose `{` ends the header line and whose `}` has its own line can be taken off cleanly.
    canKeep =
      block !== undefined && body.length === 1 && (inner.type !== "IfStatement" || blocks.length === 1) &&
      !source.slice(source.lastIndexOf("\n", at(target.span.start) - 1) + 1, block.open).includes("\n") &&
      source.slice(block.open + 1, source.indexOf("\n", block.open)).trim() === "" &&
      source.slice(source.lastIndexOf("\n", block.close - 1) + 1, block.close).trim() === "";
  }
  return { name, inside: Math.max(0, steps - 1), uses, canKeep };
}

/** Edits that remove the step: all of it, or (`keep`) only the decision/loop around the steps inside it. */
export function removeStep(source: string, ast: Ast, flowName: string, id: string, mode: "all" | "keep" = "all"): Edit[] {
  const { target } = find(ast, flowName, id);
  const { from, to } = lineRange(source, target);
  if (mode === "all") return [{ from, to, text: "" }];
  if (!describeRemoval(source, ast, flowName, id).canKeep) throw new RewriteError("This step cannot be removed while keeping what is inside it.");
  const inner = container(target)!;
  const blocks = blocksOf(source, inner);
  const body = inner.type === "IfStatement" ? blocks[0]! : blocks[blocks.length - 1]!;
  const eol = lineEnding(source);
  const unit = indentUnit(source);
  const openLineEnd = source.indexOf("\n", body.open);
  const closeLine = source.lastIndexOf("\n", body.close - 1) + 1;
  const inside = source.slice(openLineEnd + 1, closeLine);
  const dedented = inside.split(/\r?\n/).map((line) => (line.startsWith(unit) ? line.slice(unit.length) : line)).join(eol);
  return [{ from, to, text: dedented }];
}

/** Edits that remove several steps at once. A step inside another removed one goes with it. */
export function removeSteps(source: string, ast: Ast, flowName: string, ids: string[]): Edit[] {
  const all = ids.flatMap((id) => removeStep(source, ast, flowName, id)).sort((a, b) => a.from - b.from || b.to - a.to);
  return all.filter((e, i) => !all.slice(0, i).some((outer) => outer.from <= e.from && e.to <= outer.to));
}

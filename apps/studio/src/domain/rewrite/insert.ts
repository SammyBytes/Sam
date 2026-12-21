// Add a new step to a flow: a call to an agent, a check, a decision, a for-each or a loop. The new step goes on its own
// lines right after another step (or at the end of the flow), with the same indentation, and nothing else is touched.

import { type Edit, type Span, RewriteError, indentAt, indentUnit, lineEnding, offsets } from "./edit";
import { blockOf, findStatement, positionOf } from "./statements";

export type NewStep =
  | { kind: "agent"; agent: string }
  | { kind: "check"; check: string }
  | { kind: "branch" }
  | { kind: "for" }
  | { kind: "loop" };

type Node = { type: string; span: Span; name?: string; params?: { name: string }[]; body?: Node[]; [key: string]: unknown };
type Ast = { body: Node[] };

const isStatement = (node: unknown): node is Node => typeof node === "object" && node !== null && /Statement$/.test((node as Node).type ?? "");
/** Statements that end a block: nothing can come after them. */
const ENDS = new Set(["ReturnStatement", "StopStatement", "ContinueStatement", "BreakStatement", "YieldStatement"]);

const before = (a: { line: number; column: number }, b: { line: number; column: number }) => a.line < b.line || (a.line === b.line && a.column <= b.column);

/** Every list of statements in the flow (its body, branches, loop bodies), outermost first. */
function lists(node: unknown, found: Node[][] = []): Node[][] {
  if (Array.isArray(node)) {
    if (node.length > 0 && node.every(isStatement)) found.push(node as Node[]);
    node.forEach((child) => lists(child, found));
  } else if (typeof node === "object" && node !== null) {
    for (const value of Object.values(node)) lists(value, found);
  }
  return found;
}

/** Names a flow already uses for its variables (and parameters). */
export function taken(flow: Node): Set<string> {
  const names = new Set((flow.params ?? []).map((p) => p.name));
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node !== "object" || node === null) return;
    const n = node as Node;
    if ((n.type === "LetStatement" || n.type === "ForStatement") && typeof n.name === "string") names.add(n.name);
    if (n.type === "ForStatement" && typeof n.iterator === "string") names.add(n.iterator);
    Object.values(n).forEach(walk);
  };
  walk(flow.body);
  return names;
}

export function fresh(base: string, used: Set<string>): string {
  const clean = base.replace(/[^A-Za-z0-9_]/g, "_").replace(/^([^A-Za-z_])/, "_$1");
  let name = clean;
  for (let n = 2; used.has(name); n++) name = `${clean}${n}`;
  used.add(name);
  return name;
}

const lower = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);

/** The lines of the new step, without indentation on the first line. */
function linesOf(step: NewStep, flow: Node, used: Set<string>, last: string | null, unit: string): string[] {
  const input = flow.params?.[0]?.name ?? `""`;
  switch (step.kind) {
    case "agent":
      return [`let ${fresh(lower(step.agent), used)} = use unsafe ${step.agent}(${last ?? input})`];
    case "check":
      return [`let ${fresh(lower(step.check), used)} = check ${step.check}`];
    case "branch":
      return [`if (${last ? `${last}.ok` : "true"}) {`, `${unit}// Steps for when this is true`, "}"];
    case "for":
      return [`for ${fresh("item", used)} in ["first", "second"] {`, `${unit}// Steps for each item`, "}"];
    case "loop":
      return [`let ${fresh("rounds", used)} = loop with { max_rounds: 3 } {`, `${unit}stop "done", ${last ?? input}`, "}"];
  }
}

/** Where new lines go: next to which statement, in which list, at what offset and indentation. */
export function placeFor(source: string, ast: Ast, flowName: string, afterId: string | null, where: "after" | "before" = "after") {
  const flow = ast.body.find((n) => n.type === "FlowDeclaration" && n.name === flowName);
  if (!flow) throw new RewriteError("Cannot find the flow in the file any more.");
  const at = offsets(source);
  const eol = lineEnding(source);
  const all = lists(flow.body);

  let target: Node | undefined;
  let container: Node[] = [];
  let beforeIt = false;
  const pos = afterId === null ? null : positionOf(afterId);
  if (afterId !== null && !pos) throw new RewriteError("Cannot tell where that step is in the file.");
  if (pos) {
    // The innermost list holding a statement that contains the card's start.
    for (const list of all) {
      const hit = list.find((s) => before(s.span.start, pos) && before(pos, s.span.end));
      if (hit) {
        target = hit;
        container = list;
      }
    }
    if (!target) throw new RewriteError("Cannot find that step in the file any more.");
  } else {
    const top = flow.body ?? [];
    target = [...top].reverse().find((s) => !ENDS.has(s.type));
    if (!target) target = top[0];
    if (!target) throw new RewriteError("This flow has no steps to put the new one next to.");
  }
  beforeIt = ENDS.has(target.type) || (pos !== null && where === "before");

  const start = at(target.span.start);
  const lineStart = source.lastIndexOf("\n", start - 1) + 1;
  if (source.slice(lineStart, start).trim() !== "") throw new RewriteError("That step shares its line with other code, so a step cannot be added next to it.");
  const end = at(target.span.end);
  const nl = source.indexOf("\n", end);
  const lineEnd = nl < 0 ? source.length : nl;
  if (!beforeIt && source.slice(end, lineEnd).replace(/\/\/.*$/, "").trim() !== "") throw new RewriteError("That step shares its line with other code, so a step cannot be added next to it.");

  const indent = indentAt(source, start);
  /** Edits that put `lines` (without indentation) there, on their own lines. */
  const insert = (lines: string[]): Edit[] => {
    const text = lines.map((line) => (line ? `${indent}${line}` : line)).join(eol) + eol;
    if (beforeIt) return [{ from: lineStart, to: lineStart, text }];
    return nl < 0 ? [{ from: source.length, to: source.length, text: eol + text.slice(0, -eol.length) }] : [{ from: nl + 1, to: nl + 1, text }];
  };
  return { flow, target, container, pos, beforeIt, insert };
}

/**
 * Adds `step` right after the step with card id `afterId` (in the same block) — or right before it when `where` is "before" —
 * or at the end of the flow when the id is null.
 * Refuses when the neighbouring step shares its line with other code, because a new line there could land outside its block.
 */
export function addStep(source: string, ast: Ast, flowName: string, afterId: string | null, step: NewStep, where: "after" | "before" = "after"): Edit[] {
  const { flow, target, container, pos, insert } = placeFor(source, ast, flowName, afterId, where);
  const unit = indentUnit(source);
  const used = taken(flow);
  // Variable of the step before the new one, when it is a call or a check (it has `.ok`).
  const resultOf = (s: Node | undefined): string | null =>
    s?.type === "LetStatement" && typeof s.name === "string" && !["LoopExpression", "ForStatement"].includes(String((s.value as Node | undefined)?.type)) ? s.name : null;
  // The step before the new one: the neighbour it follows, or the one above the card it goes before.
  const previous = where === "before" && pos !== null && !ENDS.has(target.type) ? container[container.indexOf(target) - 1] : target;
  const lastLet = ENDS.has(target.type) ? null : resultOf(previous);
  return insert(linesOf(step, flow, used, lastLet, unit));
}

/**
 * Adds `step` inside an empty (or not) branch or body: `slotId` is a card id followed by `#then`, `#else` or `#body`.
 * An `if` with no else gets one. The step is fed the iterator of a for-each, or what the step before the block produced.
 */
export function addInto(source: string, ast: Ast, flowName: string, slotId: string, step: NewStep): Edit[] {
  const flow = ast.body.find((n) => n.type === "FlowDeclaration" && n.name === flowName);
  if (!flow) throw new RewriteError("Cannot find the flow in the file any more.");
  const match = /^(.*)#(then|else|body)$/.exec(slotId);
  const pos = match ? positionOf(match[1]!) : null;
  if (!match || !pos) throw new RewriteError("Cannot tell where that place is in the file.");
  const which = match[2] as "then" | "else" | "body";
  const statement = findStatement(ast, pos.line, pos.column);
  const at = offsets(source);
  const eol = lineEnding(source);
  const unit = indentUnit(source);
  const indent = indentAt(source, at(statement.span.start));
  const inner = `${indent}${unit}`;

  // What the new step is fed: the loop item, or the result of the step just before the whole statement.
  let container: Node[] = [];
  let holder: Node | undefined;
  for (const list of lists(flow.body)) {
    const hit = list.find((s) => before(s.span.start, pos) && before(pos, s.span.end));
    if (hit) { holder = hit; container = list; }
  }
  const previous = container[container.indexOf(holder as Node) - 1];
  const result = previous?.type === "LetStatement" && typeof previous.name === "string" && !["LoopExpression", "ForStatement"].includes(String((previous.value as Node | undefined)?.type)) ? previous.name : null;
  const iterator = statement.type === "ForStatement" && typeof statement.iterator === "string" ? statement.iterator : null;
  const text = linesOf(step, flow, taken(flow), iterator ?? result, unit).map((line) => `${inner}${line}`).join(eol);

  const block = blockOf(source, statement, which);
  if (!block) {
    if (which !== "else") throw new RewriteError("Cannot find the block of this step in the file.");
    const then = blockOf(source, statement, "then");
    if (!then) throw new RewriteError("Cannot find the block of this step in the file.");
    return [{ from: then.close + 1, to: then.close + 1, text: ` else {${eol}${text}${eol}${indent}}` }];
  }
  const closeLine = source.lastIndexOf("\n", block.close - 1) + 1;
  if (source.slice(closeLine, block.close).trim() === "") return [{ from: closeLine, to: closeLine, text: `${text}${eol}` }];
  if (source.slice(block.open + 1, block.close).trim() === "") return [{ from: block.open + 1, to: block.close, text: `${eol}${text}${eol}${indent}` }];
  throw new RewriteError("That block is written on one line with other code, so a step cannot be added into it.");
}

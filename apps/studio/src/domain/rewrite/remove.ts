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

export function find(ast: Ast, flowName: string, id: string): { flow: Node; target: Node } {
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
export function lineRange(source: string, target: Node): { from: number; to: number } {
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

export type Removals = {
  edits: Edit[];
  /** How many `return` lines go because nothing is left for them to give back. */
  returnsDropped: number;
  /** The results that a kept `return` gives back instead of a removed one. */
  returnsNow: string[];
  /** How many of the mentions of removed results were in a `return` (and so are taken care of). */
  returnMentions: number;
};

type Let = { name: string; call: boolean; statement: Node };
/** A name read inside an expression, and whether only the result as a whole (`x`, `x.value`, `x.ok`) is asked of it. */
type Read = { name: string; span: Span; whole: boolean };

const isStatements = (node: unknown): node is Node[] =>
  Array.isArray(node) && node.length > 0 && node.every((n) => typeof n === "object" && n !== null && /Statement$/.test((n as Node).type ?? ""));

export function reads(node: unknown, whole = true, out: Read[] = []): Read[] {
  if (Array.isArray(node)) node.forEach((n) => reads(n, true, out));
  else if (typeof node === "object" && node !== null) {
    const n = node as Node & { object?: Node; property?: string };
    if (n.type === "Identifier" && typeof n.name === "string") out.push({ name: n.name, span: n.span, whole });
    else if (n.type === "MemberExpression" && n.object?.type === "Identifier") reads(n.object, whole && (n.property === "value" || n.property === "ok"), out);
    else if (n.type === "MemberExpression") reads(n.object, false, out);
    else Object.values(n).forEach((v) => reads(v, true, out));
  }
  return out;
}

/**
 * Removes several steps at once (a step inside another removed one goes with it). A `return` that gave back a removed
 * result is pointed at the closest earlier agent result that stays; with none that fits, the `return` goes too.
 */
export function planRemoval(source: string, ast: Ast, flowName: string, ids: string[]): Removals {
  const all = ids.flatMap((id) => removeStep(source, ast, flowName, id)).sort((a, b) => a.from - b.from || b.to - a.to);
  const edits = all.filter((e, i) => !all.slice(0, i).some((outer) => outer.from <= e.from && e.to <= outer.to));
  const flow = ast.body.find((n) => n.type === "FlowDeclaration" && n.name === flowName)!;
  const at = offsets(source);
  const gone = (n: Node) => edits.some((e) => e.from <= at(n.span.start) && at(n.span.end) <= e.to);

  const lets: Let[] = [];
  const returns: { statement: Node; visible: Let[] }[] = [];
  const walk = (node: unknown, visible: Let[]): void => {
    if (isStatements(node)) {
      const here = [...visible];
      for (const statement of node) {
        if (statement.type === "ReturnStatement") returns.push({ statement, visible: [...here] });
        walk(Object.values(statement), here);
        if (statement.type === "LetStatement" && typeof statement.name === "string") {
          const declared = { name: statement.name, call: (statement.value as Node | undefined)?.type === "UseExpression", statement };
          lets.push(declared);
          here.push(declared);
        }
      }
    } else if (Array.isArray(node)) node.forEach((n) => walk(n, visible));
    else if (typeof node === "object" && node !== null) Object.values(node).forEach((n) => walk(n, visible));
  };
  walk(flow.body, []);

  const kept = new Set([...lets.filter((l) => !gone(l.statement)).map((l) => l.name), ...(flow.params ?? []).map((p) => p.name)]);
  const lost = new Map(lets.filter((l) => gone(l.statement) && !kept.has(l.name)).map((l) => [l.name, l]));
  const result: Removals = { edits, returnsDropped: 0, returnsNow: [], returnMentions: 0 };

  for (const { statement, visible } of returns) {
    if (gone(statement)) continue;
    const found = reads(statement.value).filter((r) => lost.has(r.name));
    if (found.length === 0) continue;
    result.returnMentions += found.length;
    const stand = visible.filter((l) => l.call && !gone(l.statement)).at(-1);
    const fits = stand && found.every((r) => r.whole && lost.get(r.name)!.call && source.slice(at(r.span.start), at(r.span.end)) === r.name);
    if (fits) {
      for (const r of found) edits.push({ from: at(r.span.start), to: at(r.span.end), text: stand.name });
      if (!result.returnsNow.includes(stand.name)) result.returnsNow.push(stand.name);
    } else {
      let range: { from: number; to: number };
      try {
        range = lineRange(source, statement);
      } catch {
        range = { from: at(statement.span.start), to: at(statement.span.end) };
      }
      edits.push({ ...range, text: "" });
      result.returnsDropped++;
    }
  }
  edits.sort((a, b) => a.from - b.from);
  return result;
}

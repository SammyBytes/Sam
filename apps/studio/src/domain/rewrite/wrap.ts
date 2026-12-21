// Wrap steps that sit next to each other in a decision, a for-each or a loop: they move inside the new block, indented.
// This is how a person draws the border around cards.

import { type Edit, RewriteError, indentAt, indentUnit, lineEnding, offsets } from "./edit";
import { positionOf } from "./statements";

export type Wrapper = "branch" | "for" | "loop";

type Node = { type: string; span: { start: { line: number; column: number }; end: { line: number; column: number } }; name?: string; params?: { name: string }[]; [key: string]: unknown };

const isStatement = (n: unknown): n is Node => typeof n === "object" && n !== null && /Statement$/.test((n as Node).type ?? "");
const within = (s: Node, pos: { line: number; column: number }) =>
  (s.span.start.line < pos.line || (s.span.start.line === pos.line && s.span.start.column <= pos.column)) &&
  (pos.line < s.span.end.line || (pos.line === s.span.end.line && pos.column <= s.span.end.column));

function lists(node: unknown, found: Node[][] = []): Node[][] {
  if (Array.isArray(node)) {
    if (node.length > 0 && node.every(isStatement)) found.push(node as Node[]);
    node.forEach((child) => lists(child, found));
  } else if (typeof node === "object" && node !== null) Object.values(node).forEach((v) => lists(v, found));
  return found;
}

function names(flow: Node): Set<string> {
  const used = new Set((flow.params ?? []).map((p) => p.name));
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n !== "object" || n === null) return;
    const node = n as Node;
    if (typeof node.name === "string" && node.type === "LetStatement") used.add(node.name);
    if (typeof node.iterator === "string") used.add(node.iterator);
    Object.values(node).forEach(walk);
  };
  walk(flow);
  return used;
}

/** The first of `base`, `base2`, … that the flow does not use yet. */
const free = (base: string, used: Set<string>) => {
  let name = base;
  for (let n = 2; used.has(name); n++) name = `${base}${n}`;
  return name;
};

/**
 * Puts the steps with these card ids inside a new decision, for-each or loop. They must be neighbours in the same block
 * and each on its own lines; the block takes their place and they are indented one level.
 */
export function wrapSteps(source: string, ast: { body: Node[] }, flowName: string, ids: string[], wrapper: Wrapper): Edit[] {
  const flow = ast.body.find((n) => n.type === "FlowDeclaration" && n.name === flowName);
  if (!flow) throw new RewriteError("Cannot find the flow in the file any more.");
  const positions = ids.map(positionOf);
  if (positions.length === 0 || positions.some((p) => p === null)) throw new RewriteError("Pick the steps to wrap first.");

  // The block that holds all of them: the innermost list where every pick falls in some statement.
  let chosen: Node[] | null = null;
  let picked: Node[] = [];
  for (const list of lists(flow.body)) {
    const hits = positions.map((pos) => list.find((s) => within(s, pos!)));
    if (hits.every(Boolean)) {
      chosen = list;
      picked = [...new Set(hits as Node[])];
    }
  }
  if (!chosen) throw new RewriteError("Those steps are not in the same block, so they cannot be wrapped together.");
  const indexes = picked.map((s) => chosen!.indexOf(s)).sort((a, b) => a - b);
  if (indexes.some((i, k) => k > 0 && i !== indexes[k - 1]! + 1)) throw new RewriteError("Those steps are not next to each other, so they cannot be wrapped together.");
  const first = chosen[indexes[0]!]!;
  const last = chosen[indexes[indexes.length - 1]!]!;

  const at = offsets(source);
  const eol = lineEnding(source);
  const start = at(first.span.start);
  const from = source.lastIndexOf("\n", start - 1) + 1;
  if (source.slice(from, start).trim() !== "") throw new RewriteError("A step shares its line with other code, so it cannot be wrapped.");
  const end = at(last.span.end);
  const nl = source.indexOf("\n", end);
  const lineEnd = nl < 0 ? source.length : source[nl - 1] === "\r" ? nl - 1 : nl;
  if (source.slice(end, lineEnd).replace(/\/\/.*$/, "").trim() !== "") throw new RewriteError("A step shares its line with other code, so it cannot be wrapped.");

  const indent = indentAt(source, start);
  const unit = indentUnit(source);
  const used = names(flow);
  const head =
    wrapper === "branch" ? "if (true) {"
    : wrapper === "for" ? `for ${free("item", used)} in ["first", "second"] {`
    : `let ${free("rounds", used)} = loop with { max_rounds: 3 } {`;
  const body = source.slice(from, lineEnd).split(/\r?\n/).map((line) => (line.trim() === "" ? line : `${unit}${line}`)).join(eol);
  return [{ from, to: lineEnd, text: `${indent}${head}${eol}${body}${eol}${indent}}` }];
}

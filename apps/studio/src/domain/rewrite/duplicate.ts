// Copy a step of a flow and paste it somewhere else (duplicate is both at once). The copy gets its own variable names,
// and pasting is refused where a name the step uses does not exist yet.

import { type Edit, type Span, RewriteError, applyEdits, offsets } from "./edit";
import { fresh, placeFor, taken } from "./insert";
import { find, lineRange, reads } from "./remove";

type Node = { type: string; span: Span; name?: string; params?: { name: string }[]; [key: string]: unknown };
type Ast = { body: Node[] };
type Mark = { from: number; to: number; name: string };

/** A copied step: its lines (without their indentation), where its own names are in them, and what it needs from outside. */
export type Clip = { text: string; marks: Mark[]; needs: string[] };

export function copyStep(source: string, ast: Ast, flowName: string, id: string): Clip {
  const { target } = find(ast, flowName, id);
  const { from, to } = lineRange(source, target);
  const raw = source.slice(from, to).replace(/\r?\n$/, "");
  const indent = /^[ \t]*/.exec(raw)![0];
  const at = offsets(source);
  const marks: Mark[] = [];
  const declared = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node !== "object" || node === null) return;
    const n = node as Node;
    if (n.type === "LetStatement" && typeof n.name === "string") {
      const start = at(n.span.start);
      const found = new RegExp(`^let\\s+(${n.name})\\b`).exec(source.slice(start));
      if (!found) throw new RewriteError("Cannot copy that step: its name is written in an unusual way.");
      const nameAt = start + found[0].length - n.name.length - from;
      marks.push({ from: nameAt, to: nameAt + n.name.length, name: n.name });
      declared.add(n.name);
    }
    Object.values(n).forEach(walk);
  };
  walk(target);
  const needs = new Set<string>();
  for (const read of reads(Object.values(target))) {
    if (!declared.has(read.name)) {
      needs.add(read.name);
      continue;
    }
    const start = at(read.span.start) - from;
    const end = at(read.span.end) - from;
    if (raw.slice(start, end) !== read.name) throw new RewriteError("Cannot copy that step: a name in it cannot be located.");
    marks.push({ from: start, to: end, name: read.name });
  }
  // Indentation is taken off each line, so the marks move back by what was taken off up to them.
  const lines = raw.split("\n");
  let offset = 0;
  let removed = 0;
  const moved: Mark[] = [];
  const out = lines.map((line) => {
    const cut = line.startsWith(indent) ? indent.length : 0;
    removed += cut;
    for (const m of marks) if (m.from >= offset && m.from <= offset + line.length) moved.push({ from: m.from - removed, to: m.to - removed, name: m.name });
    offset += line.length + 1;
    return line.slice(cut).replace(/\r$/, "");
  });
  // `\r` is dropped from the lines, so each earlier line end that had one shortens the offsets by one more.
  const crs = (position: number) => (raw.slice(0, position).match(/\r\n/g) ?? []).length;
  return { text: out.join("\n"), marks: moved.map((m) => ({ ...m, from: m.from - crs(m.from), to: m.to - crs(m.from) })), needs: [...needs] };
}

/** Names that can be read by a line placed right after (or, before a `return`, right before) `target`. */
function visibleAt(flow: Node, target: Node, beforeIt: boolean): Set<string> {
  let found = new Set<string>();
  const walk = (node: unknown, names: string[]): void => {
    if (Array.isArray(node)) {
      const here = [...names];
      for (const item of node) {
        const n = item as Node;
        const own = n?.type === "LetStatement" && typeof n.name === "string" ? n.name : null;
        if (item === target) found = new Set(own && !beforeIt ? [...here, own] : here);
        const inside = n?.type === "ForStatement" && typeof n.iterator === "string" ? [...here, n.iterator] : here;
        walk(item, inside);
        if (own) here.push(own);
      }
    } else if (typeof node === "object" && node !== null) Object.values(node).forEach((value) => walk(value, names));
  };
  walk(flow.body, (flow.params ?? []).map((p) => p.name));
  return found;
}

/** Puts a copy of a step right after the card `afterId` (or at the end of the flow). */
export function pasteStep(source: string, ast: Ast, flowName: string, afterId: string | null, clip: Clip): Edit[] {
  const { flow, target, beforeIt, insert } = placeFor(source, ast, flowName, afterId);
  const there = visibleAt(flow, target, beforeIt);
  const missing = clip.needs.find((name) => !there.has(name));
  if (missing) throw new RewriteError(`It uses ${missing}, which does not exist at that place.`);
  const used = taken(flow);
  const names = new Map<string, string>();
  for (const { name } of clip.marks) if (!names.has(name)) names.set(name, fresh(name, used));
  const text = applyEdits(clip.text, clip.marks.map((m) => ({ from: m.from, to: m.to, text: names.get(m.name)! })));
  return insert(text.split("\n"));
}

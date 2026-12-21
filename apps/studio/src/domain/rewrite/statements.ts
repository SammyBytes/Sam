// Change the conditions and options of the statements of a flow (`if`, `for`, `loop`) by editing only their text.
// A card's id ends in `line:column` of its statement, which is how a card is found in sam's AST.

import { type Edit, type Span, RewriteError, offsets } from "./edit";

export type Statement = { type: string; span: Span; [key: string]: unknown };

/** The `line` and `column` at the end of a card id such as `Tour:103:3`, or null. */
export function positionOf(id: string): { line: number; column: number } | null {
  const match = /:(\d+):(\d+)$/.exec(id);
  return match ? { line: Number(match[1]), column: Number(match[2]) } : null;
}

const KINDS = new Set(["IfStatement", "ForStatement", "LoopExpression"]);

/** The `if`, `for` or `loop` that starts at this position. */
export function findStatement(ast: unknown, line: number, column: number): Statement {
  let found: Statement | null = null;
  const walk = (node: unknown): void => {
    if (found || typeof node !== "object" || node === null) return;
    if (Array.isArray(node)) return node.forEach(walk);
    const n = node as Statement;
    if (KINDS.has(n.type) && n.span?.start.line === line && n.span.start.column === column) {
      found = n;
      return;
    }
    Object.values(n).forEach(walk);
  };
  walk(ast);
  if (!found) throw new RewriteError("Cannot find that step in the file any more.");
  return found;
}

/** Skips spaces, newlines and `//` comments from `at`. */
function skipBlank(source: string, at: number): number {
  for (;;) {
    while (at < source.length && /\s/.test(source[at]!)) at++;
    if (source.startsWith("//", at)) at = source.indexOf("\n", at) < 0 ? source.length : source.indexOf("\n", at);
    else return at;
  }
}

/** The text between the parentheses of an `if`, as a range. */
export function conditionRange(source: string, statement: Statement): { from: number; to: number } {
  const start = offsets(source)(statement.span.start);
  if (!source.startsWith("if", start)) throw new RewriteError("Cannot find the condition of this step.");
  const open = skipBlank(source, start + 2);
  if (source[open] !== "(") throw new RewriteError("Cannot find the condition of this step.");
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    const c = source[i]!;
    if (c === '"' || c === "`") {
      for (i++; i < source.length && source[i] !== c; i++) if (source[i] === "\\") i++;
    } else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return { from: open + 1, to: i };
  }
  throw new RewriteError("Cannot find the end of the condition of this step.");
}

/** Replaces the condition of an `if`; the rest of the statement stays. */
export function setCondition(source: string, statement: Statement, condition: string): Edit[] {
  const text = condition.trim();
  if (!text || /[\r\n]/.test(text)) throw new RewriteError("A condition is one line that is true or false, like triage.ok.");
  const { from, to } = conditionRange(source, statement);
  return source.slice(from, to).trim() === text ? [] : [{ from, to, text }];
}

type Options = { from: number; to: number; entries: [string, string][] } | null;

/** The `with { ... }` of a `for` or `loop` (null when it has none), as a range and its entries. */
function optionsOf(source: string, statement: Statement): Options {
  const start = offsets(source)(statement.span.start);
  const end = offsets(source)(statement.span.end);
  const match = /\bwith\s*\{([^}]*)\}/.exec(source.slice(start, end));
  if (!match) return null;
  // A `with` found after the body started belongs to something inside it.
  if (source.slice(start, start + match.index).includes("{")) return null;
  const entries = match[1]!.split(",").map((part) => part.trim()).filter(Boolean).map((part): [string, string] => {
    const colon = part.indexOf(":");
    return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()];
  });
  return { from: start + match.index, to: start + match.index + match[0].length, entries };
}

/** The value of an option of a `for` or `loop`, as written, or undefined. */
export const optionValue = (source: string, statement: Statement, name: string): string | undefined => optionsOf(source, statement)?.entries.find(([k]) => k === name)?.[1];

/** Sets (value text) or removes (null) options of a `for` or `loop`, keeping the others and the file's `{ a: 1 }` style. */
export function setOptions(source: string, statement: Statement, changes: Record<string, string | null>): Edit[] {
  const options = optionsOf(source, statement);
  const entries = new Map(options?.entries ?? []);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) entries.delete(name);
    else if (!/^[A-Za-z0-9_.-]+$/.test(value)) throw new RewriteError("An option is a number or true or false.");
    else entries.set(name, value);
  }
  const text = entries.size ? `with { ${[...entries].map(([k, v]) => `${k}: ${v}`).join(", ")} }` : "";
  if (options) {
    const before = source.slice(options.from, options.to);
    if (before === text) return [];
    // Removing the whole clause also takes the space in front of it.
    const from = text === "" && source[options.from - 1] === " " ? options.from - 1 : options.from;
    return [{ from, to: options.to, text }];
  }
  if (!text) return [];
  // No clause yet: it goes just before the body's brace.
  const afterHead = statement.type === "ForStatement" ? offsets(source)((statement.iterable as { span: Span }).span.end) : offsets(source)(statement.span.start) + 4;
  const brace = source.indexOf("{", afterHead);
  if (brace < 0) throw new RewriteError("Cannot find where the options of this step go.");
  const space = source.slice(afterHead, brace);
  return [{ from: afterHead, to: afterHead + space.length, text: ` ${text} ` }];
}

/** No loop drawn in Studio goes round more than this: a round of agents costs money. */
export const MOST_ROUNDS = 20;

/** Sets how many times a `loop` may go round. */
export const setLoopRounds = (source: string, statement: Statement, rounds: number): Edit[] => {
  if (!Number.isInteger(rounds) || rounds < 1) throw new RewriteError("A loop goes round at least once.");
  if (rounds > MOST_ROUNDS) throw new RewriteError(`A loop goes round at most ${MOST_ROUNDS} times here: every round can cost money. Lower it, or change the file if you really need more.`);
  return setOptions(source, statement, { max_rounds: String(rounds) });
};

export type Block = { open: number; close: number };

/**
 * The `{ ... }` blocks of a statement written at its top level, in order, as positions of their braces: an `if` has its
 * then block (and its else block when there is one); a `for` or `loop` has its options (when it has them) and its body.
 */
export function blocksOf(source: string, statement: Statement): Block[] {
  const at = offsets(source);
  const end = at(statement.span.end);
  const found: Block[] = [];
  let braces = 0;
  let others = 0;
  let open = -1;
  for (let i = at(statement.span.start); i < end; i++) {
    const c = source[i]!;
    if (c === '"' || c === "`") for (i++; i < end && source[i] !== c; i++) { if (source[i] === "\\") i++; }
    else if (c === "/" && source[i + 1] === "/") i = source.indexOf("\n", i) < 0 ? end : source.indexOf("\n", i);
    else if (c === "(" || c === "[") others++;
    else if (c === ")" || c === "]") others--;
    else if (c === "{" && others === 0) { if (braces++ === 0) open = i; }
    else if (c === "}" && others === 0 && --braces === 0) found.push({ open, close: i });
  }
  return found;
}

/** The block that holds the steps of an `if` branch (`then` or `else`) or of a `for`/`loop` (`body`); undefined when the file has none. */
export function blockOf(source: string, statement: Statement, which: "then" | "else" | "body"): Block | undefined {
  const blocks = blocksOf(source, statement);
  if (which === "else") return blocks[1];
  if (which === "then") return blocks[0];
  const start = offsets(source)(statement.span.start);
  const hasOptions = blocks[0] !== undefined && /\bwith\s*$/.test(source.slice(start, blocks[0].open));
  return blocks[hasOptions ? 1 : 0];
}

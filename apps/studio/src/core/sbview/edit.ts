// Changing a hand-written `.sb`: only the `key: value` a person touched is rewritten, so comments, order and layout
// stay as they were written. What cannot be changed safely is left locked. Pure: the file is not touched here.
import { callAt, write, type Block } from "./message";
import { LOCAL_ONLY, rewriteConnection } from "./connect";
import { rewriteRights } from "./rights";
import { rewrite } from "./shape";
import { type Step } from "./translate";

/** A node of the compiler's tree. Only the fields read here are trusted to be there. */
type Ast = { type: string; [key: string]: any };
type Span = { start: { line: number; column: number }; end: { line: number; column: number } };

export type Name = "model" | "system_prompt" | "max_turns" | "max_budget_usd" | "timeout" | "token_limit" | "run" | "message" | "input" | "answers" | "rights" | "connection";

/** `value` is null when the file does not say it; `locked` when it says it in a way this cannot rewrite, as `env(…)`. */
export type Field = { name: Name; value: string | number | null; locked?: string };

export type Target = { id: string; kind: "agent" | "check" | "approve"; name: string; runner?: string; fields: Field[] };

/** New values, by `target|field`. */
export type Changes = Record<string, string | number>;

export const targetId = (step: Step): string | null =>
  step.kind === "agent" || step.kind === "check" ? `${step.kind}:${step.name}` : step.kind === "approve" && step.spot ? `approve:${step.spot}` : null;

const AGENT: Name[] = ["model", "system_prompt", "max_turns", "max_budget_usd", "timeout", "token_limit"];
const CHECK: Name[] = ["run", "timeout"];
const NUMBERS: Name[] = ["max_turns", "max_budget_usd", "timeout", "token_limit"];

/** The place in the text of a line and column, both counted from 1. */
function offsets(source: string): (at: Span["start"]) => number {
  const lines = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") lines.push(i + 1);
  return (at) => lines[at.line - 1]! + at.column - 1;
}

function read(name: Name, value: Ast | undefined): Field {
  if (!value) return { name, value: null };
  if (NUMBERS.includes(name)) {
    if (value.type === "NumberLiteral") return { name, value: value.value };
    if (value.type === "DurationLiteral") return { name, value: value.value / 1000 };
  } else if (value.type === "StringLiteral" || value.type === "Literal") return { name, value: String(value.value) };
  else if (name === "run" && typeof value === "string") return { name, value };
  return { name, value: null, locked: value.type === "EnvLiteral" ? `env("${value.value}")` : value.type };
}

const declarations = (program: Ast, type: string, name: string): Ast | undefined => (program.body as Ast[]).find((d) => d.type === type && d.name === name);

/** Every node of a type, anywhere under one. */
function all(node: unknown, type: string, found: Ast[] = []): Ast[] {
  if (!node || typeof node !== "object") return found;
  if ((node as Ast).type === type) found.push(node as Ast);
  for (const [key, x] of Object.entries(node)) if (key !== "span") all(x, type, found);
  return found;
}

const spot = (e: Ast) => `${e.span?.start.line}:${e.span?.start.column}`;

const OPENING = /^use\s+(?:unsafe\s+)?[A-Za-z_]\w*\s*(?:<[^>()]*>\s*)?\(/;
const MESSAGE = /^(approve\s+)("(?:\\.|[^"\\\n])*")/;

/** One value an agent has to answer with, as its schema declares it. */
export type Answer = { name: string; type: "string" | "number" | "boolean" | "choice" | "object"; list: boolean; options: string[]; private: boolean };

export function answers(program: Ast, schema: string | undefined): Answer[] {
  const declared = schema ? declarations(program, "SchemaDeclaration", schema) : undefined;
  return (declared?.fields ?? []).map((f: Ast): Answer => {
    const list = f.fieldType?.kind === "ArrayType";
    const type = list ? f.fieldType.elementType : f.fieldType;
    const known = ["string", "number", "boolean"].includes(type?.name) ? type.name : "object";
    return { name: f.name, type: type?.kind === "EnumType" ? "choice" : known, list, options: type?.values ?? [], private: Boolean(f.sensitive) };
  });
}

/** What can be changed behind a step, or null when nothing of it can. */
export function target(program: Ast, step: Step): Target | null {
  const id = targetId(step);
  if (!id) return null;
  if (step.kind === "approve") {
    const call = all(program, "ApproveExpression").find((e) => spot(e) === step.spot);
    return call ? { id, kind: "approve", name: step.name, fields: [{ name: "message", value: call.message }] } : null;
  }
  const declared = declarations(program, step.kind === "agent" ? "AgentDeclaration" : "CheckDeclaration", step.name);
  if (!declared) return null;
  if (step.kind === "check") return { id, kind: "check", name: step.name, fields: CHECK.map((n) => read(n, asValue(declared, n))) };
  const runner = asValue(declared, "runner") ?? asValue(declared, "provider");
  return { id, kind: "agent", name: step.name, runner: runner?.value, fields: AGENT.map((n) => read(n, asValue(declared, n))) };
}

/** A property's value node. A check keeps its own as plain values, not as a list of properties. */
function asValue(declared: Ast, name: string): Ast | undefined {
  if (declared.properties) return declared.properties.find((p: Ast) => p.name === name)?.value;
  // the time limit of a check arrives already in milliseconds, under a name of its own
  if (name === "timeout" && typeof declared.timeoutMs === "number") return { type: "DurationLiteral", value: declared.timeoutMs };
  const raw = declared[name === "run" ? "command" : name];
  if (raw === undefined || raw === null) return undefined;
  return typeof raw === "string" ? { type: "StringLiteral", value: raw } : typeof raw === "number" ? { type: "NumberLiteral", value: raw } : raw;
}

const quoted = (text: string): string => `"${text.replace(/\r/g, "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t")}"`;

/** A value as the file would say it, in the style of the one it replaces. */
function literal(name: Name, value: string | number, old: string): string {
  if (typeof value === "number") {
    const unit = name === "timeout" ? /(\d+)\s*(ms|s|m|h)\b/.exec(old)?.[2] : undefined;
    return unit ? `${value}s` : String(value);
  }
  // a text written over several lines stays that way
  if (old.includes("`") && !value.includes("`") && !value.includes("${") && !value.includes("\\")) return `\`${value}\``;
  return quoted(value);
}

type Cut = { from: number; to: number; text: string };

const splice = (source: string, cuts: Cut[]): string => [...cuts].sort((a, b) => b.from - a.from).reduce((text, c) => text.slice(0, c.from) + c.text + text.slice(c.to), source);

/** The file with the new values in it. */
export function apply(source: string, program: Ast, changes: Changes): string {
  const at = offsets(source);
  const cuts: Cut[] = [];
  const added = new Map<Ast, string[]>();
  for (const [key, value] of Object.entries(changes)) {
    const [id, name] = key.split("|") as [string, Name];
    const [kind, ...rest] = id.split(":");
    // turned to HTTP, an agent keeps none of what only a local one may say, and its model goes with the connection
    if (kind === "agent" && name !== "connection" && changes[`${id}|connection`] !== undefined && (name === "rights" || name === "model" || LOCAL_ONLY.includes(name))) continue;
    if (kind === "schema") {
      const cut = rewrite(source, program, rest.join(":"), JSON.parse(String(value)), at);
      if (cut) cuts.push(cut);
      continue;
    }
    // the blocks of a step's message, kept as text until they are written as the file says them
    if (kind === "use") {
      const call = callAt(program, rest.join(":"));
      if (!call) continue;
      const [from, to] = [at(call.span.start), at(call.span.end)];
      const open = OPENING.exec(source.slice(from, to))?.[0].length;
      if (open && source[to - 1] === ")") cuts.push({ from: from + open, to: to - 1, text: write(JSON.parse(String(value)) as Block[]) });
      continue;
    }
    if (kind === "approve") {
      const call = all(program, "ApproveExpression").find((e) => spot(e) === rest.join(":"));
      if (!call) continue;
      const from = at(call.span.start);
      const found = MESSAGE.exec(source.slice(from, at(call.span.end)));
      if (found) cuts.push({ from: from + found[1]!.length, to: from + found[0].length, text: quoted(String(value)) });
      continue;
    }
    if (name === "connection") {
      cuts.push(...rewriteConnection(source, program, rest.join(":"), JSON.parse(String(value)), at));
      continue;
    }
    if (name === "rights") {
      cuts.push(...rewriteRights(source, program, rest.join(":"), JSON.parse(String(value)), at));
      continue;
    }
    const declared = declarations(program, kind === "agent" ? "AgentDeclaration" : "CheckDeclaration", rest.join(":"));
    if (!declared) continue;
    const [from, to] = [at(declared.span.start), at(declared.span.end)];
    const found = property(source.slice(from, to), name);
    if (found) cuts.push({ from: from + found.from, to: from + found.to, text: literal(name, value, source.slice(from + found.from, from + found.to)) });
    else added.set(declared, [...(added.get(declared) ?? []), `${name}: ${literal(name, value, "")}`]);
  }
  for (const [declared, lines] of added) {
    const from = at(declared.span.start), end = at(declared.span.end) - 1;
    const body = source.slice(from, end);
    const last = body.trimEnd().length;
    const comma = /[{,]$/.test(source.slice(from, from + last)) ? "" : ",";
    const indent = /\n([ \t]+)\S/.exec(body)?.[1];
    const text = indent && body.includes("\n") ? lines.map((l) => `\n${indent}${l}`).join(",") : ` ${lines.join(", ")}`;
    cuts.push({ from: from + last, to: from + last, text: comma + text });
  }
  return splice(source, cuts);
}

/** Where the value of `name:` is inside a declaration, past texts and comments that only look like it. */
function property(body: string, name: string): { from: number; to: number } | null {
  const token = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|[{}()\[\]]|[A-Za-z_]\w*\s*:/g;
  let depth = 0;
  for (let m = token.exec(body); m; m = token.exec(body)) {
    const t = m[0];
    if ("{([".includes(t)) depth++;
    else if ("})]".includes(t)) depth--;
    else if (depth === 1 && t.endsWith(":") && t.slice(0, -1).trim() === name) {
      let from = token.lastIndex;
      while (/\s/.test(body[from]!)) from++;
      const value = /^("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\d+(?:\.\d+)?(?:ms|s|m|h)?\b)/.exec(body.slice(from));
      return value ? { from, to: from + value[0].length } : null;
    }
  }
  return null;
}

/** What can be put after a step: asking a person, or calling again something the file already declares. */
export type Added = { kind: "approve"; question: string } | { kind: "check" | "agent"; name: string };

const BODIES = ["body", "thenBranch", "elseBranch"];

/** The statement that holds a place, the innermost one. */
function holding(node: unknown, place: number, at: (p: Span["start"]) => number, found: Ast | null = null): Ast | null {
  if (!node || typeof node !== "object") return found;
  for (const [key, x] of Object.entries(node)) {
    if (key === "span") continue;
    if (BODIES.includes(key) && Array.isArray(x)) {
      const inside = (x as Ast[]).find((s) => s.span && at(s.span.start) <= place && place < at(s.span.end));
      if (inside) return holding(inside, place, at, inside);
    }
    const deeper = holding(x, place, at, null);
    if (deeper) return deeper;
  }
  return found;
}

/** The file with one more step after the one at `spot`, or null when there is no clean place for it. */
export function insert(source: string, program: Ast, after: string, what: Added): string | null {
  const at = offsets(source);
  const [line, column] = after.split(":").map(Number);
  const flows = (program.body as Ast[]).filter((d) => d.type === "FlowDeclaration");
  let statement = holding({ body: flows }, at({ line: line!, column: column! }), at);
  if (!statement || statement.type === "FlowDeclaration" || statement.type === "ReturnStatement") return null;
  // `if (!r.ok) { return r }` belongs to the step before it
  const name = [statement.name].flat()[0] as string | undefined;
  const end = at(statement.span.end);
  const guard = name ? new RegExp(`^\\s*if\\s*\\(\\s*!${name}\\.ok\\s*\\)\\s*\\{\\s*return\\s+${name}\\s*\\}`).exec(source.slice(end))?.[0] ?? "" : "";
  const start = at(statement.span.start);
  const indent = /[ \t]*$/.exec(source.slice(0, start))![0];
  const fresh = (stem: string) => {
    let n = 1;
    while (new RegExp(`\\b${stem}${n}\\b`).test(source)) n++;
    return `${stem}${n}`;
  };
  const lines = added(what, fresh, name);
  return splice(source, [{ from: end + guard.length, to: end + guard.length, text: lines.map((l) => `\n${indent}${l}`).join("") }]);
}

function added(what: Added, fresh: (stem: string) => string, before: string | undefined): string[] {
  const shown = before ?? '""';
  if (what.kind !== "approve") {
    const input = before ? `\`\${${before}}\`` : '""';
    return [what.kind === "check" ? `let ${fresh("check")} = check ${what.name}?` : `let ${fresh("answer")} = use unsafe ${what.name}(${input})`];
  }
  const ok = fresh("approval");
  return [`let ${ok} = approve ${quoted(what.question)} (${shown})`, `if (!${ok}.ok) {`, `  return ${ok}`, `}`];
}

/** What changed, line by line, with the two lines around each change. */
export type Line = { mark: " " | "+" | "-" | "…"; text: string };
export function diff(before: string, after: string): Line[] {
  const a = before.split("\n"), b = after.split("\n");
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  // the middle is compared by the longest lines the two share, in order
  const x = a.slice(head, a.length - tail), y = b.slice(head, b.length - tail);
  const long = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) long[i]![j] = x[i] === y[j] ? long[i + 1]![j + 1]! + 1 : Math.max(long[i + 1]![j]!, long[i]![j + 1]!);
  const lines: Line[] = a.slice(0, head).map((text) => ({ mark: " ", text }));
  for (let i = 0, j = 0; i < x.length || j < y.length; ) {
    if (i < x.length && j < y.length && x[i] === y[j]) { lines.push({ mark: " ", text: x[i]! }); i++; j++; }
    else if (i < x.length && (j === y.length || long[i + 1]![j]! >= long[i]![j + 1]!)) lines.push({ mark: "-", text: x[i++]! });
    else lines.push({ mark: "+", text: y[j++]! });
  }
  lines.push(...a.slice(a.length - tail).map((text): Line => ({ mark: " ", text })));
  const near = lines.map((_, i) => lines.slice(Math.max(0, i - 2), i + 3).some((l) => l.mark !== " "));
  return lines.flatMap((l, i): Line[] => (near[i] ? [l] : near[i - 1] ? [{ mark: "…", text: "" }] : []));
}

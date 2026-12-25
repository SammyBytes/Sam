/**
 * `.ui.sb`: the drawing of a flow (its cards, where they sit and what joins them), written in Sam's own style.
 * It describes a drawing and runs nothing; the program is the `.sb` next to it.
 *
 * ```sb
 * ui "Review" {
 *   step start { kind: "start", x: 40, y: 80 }
 *   link start.next -> reviewer
 * }
 * ```
 *
 * @remarks The keys of a step belong to whoever draws it: they are kept as they come, so an editor can add
 * one without a new version of the compiler. It imports nothing, so a browser can bundle it alone.
 */

export type UiValue = string | number | boolean | null | UiValue[] | { [key: string]: UiValue };
export type UiLink = { from: string; out: string; to: string };
export type UiDocument = { name: string; steps: Record<string, Record<string, UiValue>>; links: UiLink[] };

/** Whether a path names a drawing and not a program. */
export const isUiFile = (path: string): boolean => path.toLowerCase().endsWith(".ui.sb");

export class UiSyntaxError extends Error {
  constructor(message: string, readonly line: number, readonly column: number) {
    super(`Line ${line}: ${message}`);
    this.name = "UiSyntaxError";
  }
}

type Token = { type: "word" | "string" | "number" | "punct" | "end"; value: string; at: number };

const PATTERNS: [Token["type"] | "skip", RegExp][] = [
  ["skip", /\s+|\/\/[^\n]*/y],
  ["string", /"(?:[^"\\\n]|\\.)*"/y],
  ["string", /`(?:[^`\\]|\\[\s\S])*`/y],
  ["number", /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y],
  ["word", /[A-Za-z_][A-Za-z0-9_]*/y],
  ["punct", /->|[{}[\]:,.]/y],
];

function tokens(source: string, fail: (message: string, at: number) => never): Token[] {
  const found: Token[] = [];
  let at = 0;
  next: while (at < source.length) {
    for (const [type, pattern] of PATTERNS) {
      pattern.lastIndex = at;
      const match = pattern.exec(source)?.[0];
      if (match === undefined) continue;
      if (type !== "skip") found.push({ type, value: match, at });
      at += match.length;
      continue next;
    }
    fail(source[at] === '"' || source[at] === "`" ? "This text is never closed." : `Unexpected '${source[at]}'.`, at);
  }
  found.push({ type: "end", value: "", at });
  return found;
}

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" };
const unquote = (raw: string): string =>
  raw.slice(1, -1).replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, (_, c: string) => (c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) : (ESCAPES[c] ?? c)));

/** Reads a drawing. Throws {@link UiSyntaxError} with the line of the first thing that is wrong. */
export function parseUi(source: string): UiDocument {
  const fail = (message: string, at: number): never => {
    const before = source.slice(0, at).split("\n");
    throw new UiSyntaxError(message, before.length, before.at(-1)!.length + 1);
  };
  const list = tokens(source, fail);
  let index = 0;
  const peek = () => list[index]!;
  const take = () => list[index++]!;
  const is = (value: string) => peek().value === value && (peek().type === "punct" || peek().type === "word");
  const eat = (value: string) => (is(value) ? (take(), true) : false);
  const need = (value: string) => void (eat(value) || fail(`Expected '${value}'.`, peek().at));
  const name = (): string => {
    const token = take();
    const found = token.type === "string" ? unquote(token.value) : token.type === "word" ? token.value : fail("Expected a name.", token.at);
    return found === "__proto__" ? fail("That name is reserved.", token.at) : found;
  };
  const value = (depth: number): UiValue => {
    if (depth > 32) fail("Too deeply nested.", peek().at);
    if (eat("[")) {
      const items: UiValue[] = [];
      while (!eat("]")) {
        items.push(value(depth + 1));
        eat(",");
      }
      return items;
    }
    if (is("{")) return record(depth + 1);
    const token = take();
    if (token.type === "string") return unquote(token.value);
    if (token.type === "number") return Number(token.value);
    if (token.value === "true" || token.value === "false") return token.value === "true";
    if (token.value === "null") return null;
    return fail("Expected a value.", token.at);
  };
  const record = (depth: number): { [key: string]: UiValue } => {
    need("{");
    const found: { [key: string]: UiValue } = {};
    while (!eat("}")) {
      const at = peek().at;
      const key = name();
      if (Object.hasOwn(found, key)) fail(`'${key}' is written twice.`, at);
      need(":");
      found[key] = value(depth);
      eat(",");
    }
    return found;
  };

  // the edition is accepted as in any `.sb`; a drawing has nothing that depends on it
  if (eat("edition")) name();
  need("ui");
  const document: UiDocument = { name: name(), steps: {}, links: [] };
  const ends: { id: string; at: number }[] = [];
  need("{");
  while (!eat("}")) {
    const at = peek().at;
    if (eat("step")) {
      const id = name();
      if (Object.hasOwn(document.steps, id)) fail(`Step '${id}' is written twice.`, at);
      const step = record(0);
      if (typeof step.kind !== "string") fail(`Step '${id}' needs a 'kind'.`, at);
      document.steps[id] = step;
    } else if (eat("link")) {
      const from = name();
      need(".");
      const out = name();
      need("->");
      const to = name();
      document.links.push({ from, out, to });
      ends.push({ id: from, at }, { id: to, at });
    } else fail("Expected 'step' or 'link'.", at);
  }
  if (peek().type !== "end") fail("Nothing may follow the drawing.", peek().at);
  for (const end of ends) if (!Object.hasOwn(document.steps, end.id)) fail(`A link names '${end.id}', which is not a step.`, end.at);
  return document;
}

const word = (text: string): string => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(text) ? text : JSON.stringify(text));
// text of several lines stays in several lines
const quote = (text: string): string => (text.includes("\n") ? "`" + text.replace(/[\\`\r]/g, (c) => (c === "\r" ? "\\r" : "\\" + c)) + "`" : JSON.stringify(text));

function write(value: UiValue): string {
  if (typeof value === "string") return quote(value);
  if (Array.isArray(value)) return `[${value.map(write).join(", ")}]`;
  if (value && typeof value === "object") {
    const pairs = entries(value).map(([k, v]) => `${word(k)}: ${write(v)}`);
    return pairs.length ? `{ ${pairs.join(", ")} }` : "{}";
  }
  return typeof value === "number" && !Number.isFinite(value) ? "null" : String(value);
}

const entries = (record: { [key: string]: UiValue | undefined }) => Object.entries(record).filter((e): e is [string, UiValue] => e[1] !== undefined);

/** Writes a drawing as `parseUi` reads it. A key without a value (`undefined`) is left out. */
export function printUi(document: UiDocument): string {
  const lines = [`ui ${JSON.stringify(document.name)} {`];
  for (const [id, step] of Object.entries(document.steps)) {
    lines.push(`  step ${word(id)} {`, ...entries(step).map(([k, v]) => `    ${word(k)}: ${write(v)}`), "  }");
  }
  for (const l of document.links) lines.push(`  link ${word(l.from)}.${word(l.out)} -> ${word(l.to)}`);
  lines.push("}", "");
  return lines.join("\n");
}

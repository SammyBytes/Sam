// What a step sends its agent: the argument of `use Agent(…)`, read as the text a person wrote and the data put in
// it, and written back as Sam says it. Anything else (a call, an operation) is left as it is. Pure.
import { answers } from "./edit";

type Ast = { type: string; [key: string]: any };

/** `fields` null is the whole value. `bare` is a field written on its own, without its name before it. */
export type Block = { text: string } | { from: string; fields: string[] | null; bare?: boolean };

export type Source = { from: string; name: string; /** Something the flow is given when it starts. */ input?: boolean; fields: { name: string; type: string; private: boolean }[] };

export type Message = { blocks: Block[]; sources: Source[] };

const path = (e: Ast | undefined): string | null => {
  if (e?.type === "Identifier") return e.name ?? e.value;
  if (e?.type !== "MemberExpression") return null;
  const owner = path(e.object);
  return owner && typeof e.property === "string" ? `${owner}.${e.property}` : null;
};

/** A reference as a block: one field of something known, or the whole of what it names. */
function reference(ref: string, sources: Source[]): Block {
  const dot = ref.lastIndexOf(".");
  const owner = sources.find((s) => s.from === ref.slice(0, dot));
  return dot > 0 && owner?.fields.some((f) => f.name === ref.slice(dot + 1)) ? { from: owner.from, fields: [ref.slice(dot + 1)], bare: true } : { from: ref, fields: null };
}

/** The blocks of an argument, or null when it says something these cannot. */
export function read(argument: Ast, sources: Source[]): Block[] | null {
  if (argument.type === "StringLiteral" || argument.type === "Literal") return typeof argument.value === "string" ? [{ text: argument.value }] : null;
  const single = path(argument);
  if (single) return [reference(single, sources)];
  if (argument.type !== "TemplateLiteral") return null;
  const blocks: Block[] = [];
  let text = String(argument.quasis[0]?.value ?? "");
  for (const [i, expression] of (argument.expressions as Ast[]).entries()) {
    const ref = path(expression);
    if (!ref) return null;
    let block = reference(ref, sources);
    // `name: ${thing.name}` on a line of its own is that field, chosen
    if ("from" in block && block.fields) {
      const label = `${block.fields[0]}: `;
      if (text.endsWith(label) && /(^|\n)$/.test(text.slice(0, -label.length))) {
        text = text.slice(0, -label.length);
        block = { from: block.from, fields: block.fields };
      }
    }
    const last = blocks.at(-1);
    if (text === "\n" && "from" in block && !block.bare && last && "from" in last && !last.bare && last.from === block.from && last.fields && block.fields) last.fields.push(...block.fields);
    else {
      if (text) blocks.push({ text });
      blocks.push(block);
    }
    text = String(argument.quasis[i + 1]?.value ?? "");
  }
  if (text || !blocks.length) blocks.push({ text });
  return blocks;
}

const OPEN = "\u0001", CLOSE = "\u0002";
export const mark = (ref: string): string => `${OPEN}${ref}${CLOSE}`;
export const MARKED = /\u0001([^\u0002]*)\u0002/;

/** The blocks as one text to write in, each value marked where it goes. */
export const toText = (blocks: Block[]): string => blocks.map((b) => ("text" in b ? b.text : !b.fields ? mark(b.from) : b.fields.map((f) => (b.bare ? mark(`${b.from}.${f}`) : `${f}: ${mark(`${b.from}.${f}`)}`)).join("\n"))).join("");

export function fromText(text: string, sources: Source[]): Block[] {
  const blocks = text.split(MARKED).flatMap((part, i): Block[] => (i % 2 ? [reference(part, sources)] : part ? [{ text: part }] : []));
  return blocks.length ? blocks : [{ text: "" }];
}

const inside = (text: string): string => text.replace(/\r/g, "").replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");

/** The argument as the file says it. */
export function write(blocks: Block[]): string {
  const data = blocks.filter((b) => "from" in b);
  const texts = blocks.map((b) => ("text" in b ? b.text : "")).join("");
  const only = data[0];
  // one value alone is passed as it is, without becoming a text
  if (data.length === 1 && !texts && only && "from" in only) {
    if (!only.fields) return only.from;
    if (only.bare && only.fields.length === 1) return `${only.from}.${only.fields[0]}`;
  }
  if (!data.length && !/[\n\\"]/.test(texts)) return `"${texts}"`;
  const part = (b: Block) => {
    if ("text" in b) return inside(b.text);
    if (!b.fields) return `\${${b.from}}`;
    return b.fields.map((f) => (b.bare ? `\${${b.from}.${f}}` : `${f}: \${${b.from}.${f}}`)).join("\n");
  };
  return `\`${blocks.map(part).join("")}\``;
}

/** The message as a person reads it, each value shown by the name it has. */
export const plain = (blocks: Block[]): string => blocks.map((b) => ("text" in b ? b.text : b.fields ? b.fields.map((f) => (b.bare ? `‹${f}›` : `${f}: ‹${f}›`)).join("\n") : `‹${b.from}›`)).join("");

/** Every node of a type, anywhere under one. */
function all(node: unknown, type: string, found: Ast[] = []): Ast[] {
  if (!node || typeof node !== "object") return found;
  if ((node as Ast).type === type) found.push(node as Ast);
  for (const [key, x] of Object.entries(node)) if (key !== "span") all(x, type, found);
  return found;
}

export const callAt = (program: Ast, spot: string): Ast | undefined => all(program, "UseExpression").find((e) => `${e.span?.start.line}:${e.span?.start.column}` === spot);

const before = (a: { line: number; column: number }, b: { line: number; column: number }) => a.line < b.line || (a.line === b.line && a.column <= b.column);
const holds = (s: Ast, at: { line: number; column: number }) => s.span && before(s.span.start, at) && before(at, s.span.end);

/** What has a name where the call is written: the flow's inputs and every value set before it, nearest last. */
export function sources(program: Ast, spot: string): Source[] {
  const [line, column] = spot.split(":").map(Number);
  const at = { line: line!, column: column! };
  const flow = (program.body as Ast[]).find((d) => d.type === "FlowDeclaration" && all(d, "UseExpression").some((e) => holds(e, at)));
  if (!flow) return [];
  const declared = (type: string, name: string) => (program.body as Ast[]).find((d) => d.type === type && d.name === name);
  const shape = (schema: string | undefined) => answers(program, schema).map((a) => ({ name: a.name, type: a.type, private: a.private }));
  const found: Source[] = (flow.params as { name: string; type?: any }[]).map((p) => ({ from: p.name, name: p.name, input: true, fields: shape(p.type?.name) }));
  const add = (statement: Ast) => {
    const value = statement.value as Ast | undefined;
    const name = [statement.name].flat()[0];
    if (statement.type !== "LetStatement" || typeof name !== "string" || !value) return;
    const plain = (fields: string[]) => fields.map((f) => ({ name: f, type: "string", private: false }));
    // without `?` a call gives `{ ok, value }`, and the answer is inside `value`
    const wrapped = !statement.propagate && (value.type === "UseExpression" || value.type === "ApiCallExpression") ? `${name}.value` : name;
    const api = value.type === "ApiCallExpression" ? declared("ApiDeclaration", value.apiName) : undefined;
    const returns = api?.returns?.name ?? api?.returns;
    const fields = value.type === "UseExpression" ? shape(value.schema) : api ? shape(typeof returns === "string" ? returns : undefined) : value.type === "CheckExpression" && !statement.propagate ? plain(["ok", "exit_code", "output_tail"]) : [];
    found.push({ from: wrapped, name, fields });
  };
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const s of node as Ast[]) {
        if (holds(s, at)) {
          if (s.type === "ForStatement" && typeof s.iterator === "string") found.push({ from: s.iterator, name: s.iterator, fields: [] });
          return walk(s);
        }
        add(s);
      }
      return;
    }
    const n = node as Ast;
    if (n.type === "ForStatement" && typeof n.iterator === "string" && !found.some((f) => f.from === n.iterator)) found.push({ from: n.iterator, name: n.iterator, fields: [] });
    for (const [key, x] of Object.entries(n)) if (key !== "span") walk(x);
  };
  walk(flow.body);
  return found;
}

/** The message of the call at a place, or null when it cannot be changed here. */
export function messageAt(program: Ast, spot: string): Message | null {
  const call = callAt(program, spot);
  if (!call) return null;
  const known = sources(program, spot);
  const blocks = read(call.inputPrompt, known);
  return blocks ? { blocks, sources: known } : null;
}

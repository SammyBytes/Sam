// What a `.sb` agent answers with: its `schema`, read as the fields the editor knows and written back. A field
// nobody touched keeps its own lines, comments included. A field the file reads elsewhere is not renamed, retyped
// or removed here: that would leave those places pointing at nothing. Pure.
import { field, type Field } from "../schema";

type Ast = { type: string; [key: string]: any };

const KNOWN = ["string", "number", "boolean"];
const declaration = (program: Ast, name: string): Ast | undefined => (program.body as Ast[]).find((d) => d.type === "SchemaDeclaration" && d.name === name);

/** A field of the file keeps `o:<name>` as its id, so a rename can be told from a new field. */
export const original = (name: string): string => `o:${name}`;

export function shapeOf(program: Ast, schema: string): Field[] | null {
  const declared = declaration(program, schema);
  return declared ? (declared.fields as Ast[]).map((f) => {
    const list = f.fieldType?.kind === "ArrayType";
    const type = list ? f.fieldType.elementType : f.fieldType;
    const kind = type?.kind === "EnumType" ? "choice" : KNOWN.includes(type?.name) ? type.name : "object";
    return field(f.name, kind, { id: original(f.name), list, options: type?.values ?? [], ...(f.sensitive ? { private: true } : {}) });
  }) : null;
}

/** What is compared and kept as a pending change: only what the file can say. */
export const said = (fields: Field[]): string => JSON.stringify(fields.map((f) => ({ id: f.id, name: f.name, type: f.type, list: f.list, options: f.type === "choice" ? f.options : [], private: Boolean(f.private) })));

const identifier = (name: string): string => {
  const clean = name.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().replace(/\s+/g, "_").replace(/\W/g, "") || "dato";
  return /^\d/.test(clean) ? `_${clean}` : clean;
};

/** Names as the file can say them, none twice. */
export function named(fields: Field[]): Field[] {
  const used = new Set<string>();
  return fields.map((f) => {
    const stem = identifier(f.name);
    let name = stem;
    for (let n = 2; used.has(name); n++) name = `${stem}_${n}`;
    used.add(name);
    return { ...f, name };
  });
}

const typeText = (f: Field): string => (f.type === "choice" ? (f.options.length ? f.options.map((o) => JSON.stringify(o)).join(" | ") : "string") : f.type === "object" ? "string" : f.type);

/** The declaration with these fields, or null when they say what it already says. */
export function rewrite(source: string, program: Ast, schema: string, fields: Field[], at: (p: { line: number; column: number }) => number): { from: number; to: number; text: string } | null {
  const declared = declaration(program, schema);
  const was = shapeOf(program, schema);
  if (!declared || !was) return null;
  const next = named(fields);
  if (said(next) === said(was)) return null;
  const from = at(declared.span.start), to = at(declared.span.end);
  const whole = source.slice(from, to);
  const old = declared.fields as Ast[];
  const open = whole.indexOf("{") + 1;
  // each field's own piece: what stands above it, itself, and what is left on its line
  let end = from + open;
  const pieces = new Map(old.map((f) => {
    const start = at(f.span.start), stop = at(f.span.end);
    const rest = /^[ \t]*,?[ \t]*(\/\/[^\n]*)?/.exec(source.slice(stop, to - 1))!;
    const piece = { lead: source.slice(end, start), body: source.slice(start, stop), note: rest[1] ?? "" };
    end = stop + rest[0].length;
    return [original(f.name), piece];
  }));
  const closing = source.slice(end, to - 1);
  const oneLine = !whole.includes("\n");
  const indent = /\n([ \t]+)\S/.exec(whole)?.[1] ?? "  ";
  const rows = next.map((f, i) => {
    const piece = pieces.get(f.id);
    const before = was.find((w) => w.id === f.id);
    const kept = piece && before && said([before]) === said([f]);
    // a field of another schema keeps the name of that schema
    const type = before?.type === "object" && f.type === "object" ? (old.find((o) => original(o.name) === f.id)!.fieldType.elementType ?? old.find((o) => original(o.name) === f.id)!.fieldType).name : typeText(f);
    const body = kept ? piece.body : `${f.name}: ${type}${f.list ? "[]" : ""}${f.private && f.type === "string" ? " sensitive" : ""}`;
    const comma = i < next.length - 1 ? "," : "";
    if (oneLine) return ` ${body}${comma}`;
    const lead = piece ? piece.lead.replace(/^[ \t]*\n/, "").replace(/[ \t]+$/, "") : "";
    return `\n${lead}${indent}${body}${comma}${piece?.note ? ` ${piece.note}` : ""}`;
  });
  return { from, to, text: `${whole.slice(0, open)}${rows.join("")}${oneLine ? " " : closing.replace(/^[ \t]*\n?/, "\n")}}` };
}

/** Every node, with what holds it. */
function walk(node: unknown, visit: (n: Ast) => void): void {
  if (!node || typeof node !== "object") return;
  if ((node as Ast).type) visit(node as Ast);
  for (const [key, x] of Object.entries(node)) if (key !== "span") walk(x, visit);
}

/** The fields of a schema the file reads somewhere, and by whom. */
export function readers(program: Ast, schema: string): Record<string, string[]> {
  const found: Record<string, Set<string>> = {};
  for (const flow of (program.body as Ast[]).filter((d) => d.type === "FlowDeclaration")) {
    const holds = new Set<string>();
    walk(flow.body, (n) => {
      if (n.type === "LetStatement" && n.value?.type === "UseExpression" && n.value.schema === schema) for (const name of [n.name].flat()) holds.add(name);
    });
    const owner = (e: Ast): boolean => (e.type === "Identifier" ? holds.has(e.name ?? e.value) : e.type === "MemberExpression" && e.property === "value" && owner(e.object));
    const note = (node: unknown, who: string) => walk(node, (n) => {
      if (n.type === "MemberExpression" && n.property !== "value" && owner(n.object)) (found[n.property] ??= new Set()).add(who);
    });
    walk(flow.body, (n) => {
      if (n.type === "IfStatement") note(n.condition, "if");
      if (n.type === "UseExpression") note(n.inputPrompt, n.agentName);
      if (n.type === "ApiCallExpression") note(n.arguments, n.apiName);
      if (n.type === "ApproveExpression") note(n, "approve");
    });
    note(flow.body, "flow");
  }
  return Object.fromEntries(Object.entries(found).map(([name, who]) => [name, who.size > 1 ? [...who].filter((w) => w !== "flow") : [...who]]));
}

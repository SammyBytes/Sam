// The answer written as text, one field per line and indented for what goes inside: reading it, writing it back.

import { camel, field, readField, type Field } from "./schema";

export type Problem = { line: number; text: string };
export const WORDS_SHOWN = ["texto", "número", "sí/no", "objeto", "lista", "lista de números", "lista de objetos"];
const INDENT = "  ";

export const typeWord = (f: Field): string => {
  if (f.type === "choice") return `${f.options.join(", ")}${f.options.length === 1 ? "," : ""}`;
  const one = { string: "texto", number: "número", boolean: "sí/no", object: "objeto" }[f.type];
  if (!f.list) return one;
  return f.type === "string" ? "lista" : f.type === "object" ? "lista de objetos" : f.type === "number" ? "lista de números" : "lista de sí/no";
};
export const toText = (fields: Field[], depth = 0): string =>
  fields.map((f) => {
    const inside = f.type === "object" && f.fields.length > 0;
    const line = `${INDENT.repeat(depth)}${f.name}${inside && !f.list ? "" : `: ${f.list && f.type === "choice" ? `lista de ${typeWord(f)}` : typeWord(f)}`}`;
    return inside ? `${line}\n${toText(f.fields, depth + 1)}` : line;
  }).join("\n");

/** Whether a line may have others indented under it: it says no type, a list, or an object. */
export const canHold = (line: string): boolean => {
  const kind = line.split(":").slice(1).join(":").trim().toLowerCase();
  return line.trim() !== "" && (kind === "" || /^(lista( de objetos?)?|objeto)$/.test(kind));
};

/** Reads the whole text. A field keeps the id it had, by name or else by place, so a rename stays the same field. */
export function fromText(text: string, previous: Field[]): { fields: Field[]; problems: Problem[] } {
  type Node = { field: Field; indent: number; raw: string; children: Node[] };
  const problems: Problem[] = [];
  const top: Node[] = [];
  const stack: Node[] = [];
  text.split("\n").forEach((raw, line) => {
    if (!raw.trim()) return;
    const indent = raw.length - raw.trimStart().length;
    const read = readField(raw.trim());
    if (!read) return void problems.push({ line, text: "Falta el nombre." });
    if ("problem" in read) return void problems.push({ line, text: read.problem });
    while (stack.length && stack.at(-1)!.indent >= indent) stack.pop();
    const parent = stack.at(-1);
    if (parent && !canHold(parent.raw)) return void problems.push({ line, text: `«${parent.field.name}» ya tiene tipo: no puede llevar campos dentro.` });
    const siblings = parent ? parent.children : top;
    if (siblings.some((n) => camel(n.field.name) === camel(read.field.name))) return void problems.push({ line, text: `«${read.field.name}» está repetido.` });
    const node = { field: read.field, indent, raw: raw.trim(), children: [] };
    siblings.push(node);
    stack.push(node);
  });
  const build = (nodes: Node[], before: Field[]): Field[] => {
    const names = new Set(nodes.map((n) => n.field.name));
    return nodes.map((n, i) => {
      const old = before.find((f) => f.name === n.field.name) ?? (before[i] && !names.has(before[i]!.name) ? before[i] : undefined);
      const f = { ...n.field, id: old?.id ?? n.field.id };
      if (!n.children.length) return f;
      return { ...f, type: "object" as const, list: /^lista/i.test(n.raw.split(":")[1]?.trim() ?? ""), options: [], fields: build(n.children, old?.fields ?? []) };
    });
  };
  return { fields: build(top, previous), problems };
}
export const example = (): Field[] => [field("aprobado", "boolean"), field("prioridad", "choice", { options: ["alta", "media", "baja"] }), field("hallazgos", "object", { list: true, fields: [field("titulo", "string"), field("horas", "number")] })];

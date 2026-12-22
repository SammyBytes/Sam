// The shape of an answer: typed fields, the quick way of writing one, and the `schema` blocks they stand for.

export type FieldType = "string" | "number" | "boolean" | "choice" | "object";
export type Field = { id: string; name: string; type: FieldType; list: boolean; options: string[]; fields: Field[] };
/** What a piece of data is to the steps that read it. */
export type DataType = FieldType | "array";

let serial = 0;
export const field = (name: string, type: FieldType, more: Partial<Field> = {}): Field => ({ id: `f${Date.now().toString(36)}${(serial++).toString(36)}`, name, type, list: false, options: [], fields: [], ...more });
/** A copy with ids of its own. */
export const copyField = (f: Field): Field => field(f.name, f.type, { list: f.list, options: [...f.options], fields: f.fields.map(copyField) });
export const dataType = (f: Field): DataType => (f.list ? "array" : f.type);
export const isYesNo = (f: Field): boolean => f.type === "boolean" && !f.list;

export const TYPES: { id: FieldType; label: string }[] = [
  { id: "string", label: "Texto" }, { id: "number", label: "Número" }, { id: "boolean", label: "Sí/No" }, { id: "choice", label: "Opciones" }, { id: "object", label: "Objeto" },
];
export const cleanName = (name: string): string => name.trim().replace(/\s+/g, " ").replace(/[.{}:[\]|]/g, "");

const plain = (text: string) => text.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const WORDS: Record<string, FieldType> = { texto: "string", string: "string", numero: "number", number: "number", "si/no": "boolean", "si o no": "boolean", booleano: "boolean", boolean: "boolean", opciones: "choice", objeto: "object" };
/** With only a name, the type it surely has; anything doubtful is text. */
function guess(name: string): FieldType {
  const n = plain(name);
  if (/^(aprobad[oa]|aprueba|listo|lista_para|valido|valida|ok)$/.test(n) || /^(es|hay|esta)[_ ]/.test(n)) return "boolean";
  if (/^(puntuacion|nota|total|cantidad|numero|horas|precio|edad)$/.test(n)) return "number";
  return "string";
}

/** What a written line would make: the field, or why not yet. */
export type Read = { field: Field } | { problem: string } | null;
/**
 * Reads one field written by hand: `aprobado`, `nota: número`, `pasos: texto[]`, `prioridad: alta | baja`,
 * `hallazgos: lista de objetos`. A single word after the colon that is not a type is a typo, not an option.
 */
export function readField(typed: string): Read {
  const [head = "", ...rest] = typed.split(":");
  let name = head.trim();
  let list = /\[\]$/.test(name);
  name = cleanName(name.replace(/\[\]$/, ""));
  if (!name) return null;
  let kind = rest.join(":").trim();
  if (/\[\]$/.test(kind)) { list = true; kind = kind.replace(/\[\]$/, "").trim(); }
  const many = /^lista( de)?\b/i.exec(kind);
  if (many) { list = true; kind = kind.slice(many[0].length).trim(); }
  if (!kind) return { field: field(name, many ? "string" : guess(name), { list }) };
  const known = WORDS[plain(kind)] ?? WORDS[plain(kind).replace(/s$/, "")];
  if (known) return { field: field(name, known, { list }) };
  if (!/[|,]/.test(kind)) return { problem: `¿«${kind}»? Los tipos son texto, número, sí/no u objeto. Para opciones, sepáralas con comas` };
  const options = [...new Set(kind.split(/[|,]/).map((o) => o.trim().replace(/["\\]/g, "")).filter(Boolean))];
  return { field: field(name, "choice", { list, options }) };
}
export function parseField(typed: string): Field | null {
  const read = readField(typed);
  return read && "field" in read ? read.field : null;
}

/** A field's type in words: "Lista de opciones: alta, baja". */
export function typeText(f: Field): string {
  const one = f.type === "choice" ? `opciones${f.options.length ? `: ${f.options.join(", ")}` : ""}` : f.type === "object" ? `objeto (${f.fields.map((x) => x.name).join(", ") || "sin campos"})` : TYPES.find((t) => t.id === f.type)!.label.toLowerCase();
  return f.list ? `lista de ${one}` : one;
}

const ascii = (text: string) => text.normalize("NFD").replace(/[^A-Za-z0-9 _]/g, "");
export const Pascal = (name: string) => ascii(name).split(/[ _]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("") || "Step";
export const camel = (name: string) => { const p = Pascal(name); return p[0]!.toLowerCase() + p.slice(1); };

/** The `schema` blocks for these fields, those of nested objects first. */
export function schemaBlocks(name: string, fields: Field[]): string[] {
  const nested: string[] = [];
  const rows = fields.map((f) => {
    let type: string = f.type;
    if (f.type === "choice") type = f.options.length ? f.options.map((o) => JSON.stringify(o)).join(" | ") : "string";
    if (f.type === "object") {
      if (!f.fields.length) type = "string";
      else { type = `${name}${Pascal(f.name)}`; nested.push(...schemaBlocks(type, f.fields)); }
    }
    return `  ${camel(f.name)}: ${type}${f.list ? "[]" : ""}`;
  });
  return [...nested, `schema ${name} {`, rows.join(",\n"), "}", ""];
}

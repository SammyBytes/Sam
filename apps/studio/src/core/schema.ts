import { fieldName } from "./names";
import { tr } from "../i18n";


export type FieldType = "string" | "number" | "boolean" | "choice" | "object";

export type Field = { id: string; name: string; type: FieldType; list: boolean; options: string[]; fields: Field[]; /** What the agent must put here, in the person's words. */ about?: string; /** Later models get a placeholder instead of the value. */ private?: boolean };

/** What a piece of data is to the steps that read it. */
export type DataType = FieldType | "array";

let serial = 0;

export const field = (name: string, type: FieldType, more: Partial<Field> = {}): Field => ({ id: `f${Date.now().toString(36)}${(serial++).toString(36)}`, name, type, list: false, options: [], fields: [], ...more });

/** A copy with ids of its own. */
export const copyField = (f: Field): Field => field(f.name, f.type, { list: f.list, options: [...f.options], fields: f.fields.map(copyField), about: f.about, ...(f.private ? { private: true } : {}) });

/** Sam only takes `sensitive` on `string` and `string[]`. */
export const canLock = (f: Field): boolean => f.type === "string";

const isPrivate = (f: Field): boolean => canLock(f) && f.private === true;

export const anyPrivate = (fields: Field[]): boolean => fields.some((f) => isPrivate(f) || (f.type === "object" && anyPrivate(f.fields)));

export const dataType = (f: Field): DataType => (f.list ? "array" : f.type);

export const isYesNo = (f: Field): boolean => f.type === "boolean" && !f.list;

export const TYPES: { id: FieldType; label: string }[] = [
  { id: "string", get label() { return tr("type-text"); } }, { id: "number", get label() { return tr("type-number"); } }, { id: "boolean", get label() { return tr("type-yesno"); } }, { id: "choice", get label() { return tr("type-choice"); } }, { id: "object", get label() { return tr("type-object"); } },
];

export const cleanName = (name: string): string => name.trim().replace(/\s+/g, " ").replace(/[.{}:[\]|]/g, "");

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
    return `  ${fieldName(f.name)}: ${type}${f.list ? "[]" : ""}${isPrivate(f) ? " sensitive" : ""}`;
  });
  return [...nested, `schema ${name} {`, rows.join(",\n"), "}", ""];
}

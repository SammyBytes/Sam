// What a pasted example of a service's reply offers to later cards.
import type { FieldType } from "../schema";

export type Found = { name: string; type: FieldType; list: boolean; sample: string };

const KINDS: Record<string, FieldType> = { string: "string", number: "number", boolean: "boolean" };

function found(name: string, value: unknown): Found | null {
  const list = Array.isArray(value);
  const one = list ? (value as unknown[])[0] : value;
  const type = KINDS[typeof one];
  if (!type || !/^[A-Za-z_]\w*$/.test(name)) return null;
  return { name, type, list, sample: String(list ? (value as unknown[]).join(", ") : value).slice(0, 40) };
}

/** `null` when the text is not a reply Studio can read: it must be one JSON object. */
export function offered(text: string): Found[] | null {
  try {
    const reply: unknown = JSON.parse(text);
    if (!reply || typeof reply !== "object" || Array.isArray(reply)) return null;
    return Object.entries(reply).flatMap(([name, value]) => found(name, value) ?? []);
  } catch {
    return null;
  }
}

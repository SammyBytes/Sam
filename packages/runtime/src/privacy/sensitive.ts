import { unwrap } from "./unwrap";
import { z } from "zod";

const marked = new WeakSet<object>();

/** Marks a field as `sensitive`: its values never reach a model. */
export function sensitive<T extends z.ZodTypeAny>(schema: T): T {
  marked.add(schema);
  return schema;
}

export const isSensitive = (schema: z.ZodTypeAny): boolean => marked.has(schema);

export interface SensitiveValue {
  field: string;
  value: string;
}

/** The values of `value` that its schema marks, however deeply nested. */
export function sensitiveValues(schema: z.ZodTypeAny, value: unknown, field = "value", inside = false): SensitiveValue[] {
  const hidden = inside || marked.has(schema);
  const base = unwrap(schema);

  if (base instanceof z.ZodArray && Array.isArray(value)) {
    return value.flatMap((item) => sensitiveValues(base.element as z.ZodTypeAny, item, field, hidden));
  }
  if (base instanceof z.ZodObject && value !== null && typeof value === "object") {
    return Object.entries(base.shape).flatMap(([name, child]) =>
      sensitiveValues(child as z.ZodTypeAny, (value as Record<string, unknown>)[name], name, hidden),
    );
  }
  return hidden && typeof value === "string" && value !== "" ? [{ field, value }] : [];
}

/** The strings of `value` that its schema does not mark, with the field each sits in. */
export function plainValues(schema: z.ZodTypeAny | undefined, value: unknown, field = "value"): SensitiveValue[] {
  if (schema && marked.has(schema)) return [];
  const base = schema && unwrap(schema);
  if (Array.isArray(value)) {
    const element = base instanceof z.ZodArray ? (base.element as z.ZodTypeAny) : undefined;
    return value.flatMap((item) => plainValues(element, item, field));
  }
  if (value !== null && typeof value === "object") {
    const shape = base instanceof z.ZodObject ? (base.shape as Record<string, z.ZodTypeAny>) : {};
    return Object.entries(value).flatMap(([name, item]) => plainValues(shape[name], item, name));
  }
  return typeof value === "string" && value !== "" ? [{ field, value }] : [];
}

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

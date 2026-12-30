import { z } from "zod";

const marked = new WeakSet<object>();

/** Marks a field as `unique`: a store never keeps two records with the same value. */
export function unique<T extends z.ZodTypeAny>(schema: T): T {
  marked.add(schema);
  return schema;
}

/** The fields of a record schema that are `unique`. */
export function uniqueFields(schema: z.ZodTypeAny): string[] {
  if (!(schema instanceof z.ZodObject)) return [];
  return Object.entries(schema.shape).flatMap(([name, field]) => (marked.has(field as object) ? [name] : []));
}

/** A list whose items do not repeat their `unique` fields. */
export function distinct<T extends z.ZodArray>(list: T): T {
  return list.superRefine((items, context) => {
    for (const field of uniqueFields(list.element as z.ZodTypeAny)) {
      const seen = new Set<unknown>();
      items.forEach((item, index) => {
        const value = (item as Record<string, unknown>)[field];
        // absent values repeat nothing
        if (value === null || value === undefined) return;
        if (seen.has(value)) context.addIssue({ code: "custom", message: `'${field}' is unique and repeats`, path: [index, field] });
        seen.add(value);
      });
    }
  }) as T;
}

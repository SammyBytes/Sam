import { z } from "zod";

/**
 * Builds a deterministic example value for a Zod schema.
 *
 * @remarks
 * Used by the mock runner and by `sam run --dry-run`. Object fields take the
 * first enum value when present, otherwise a zero-like value of the same type.
 *
 * @param schema - Schema the flow expects from an agent call.
 * @returns A value that satisfies the common primitive and object shapes.
 */
export function mockValueFromSchema(schema: z.ZodTypeAny): unknown {
  const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" }) as {
    type?: string;
    properties?: Record<string, { type?: string; enum?: unknown[] }>;
  };

  if (jsonSchema.type === "object" && jsonSchema.properties) {
    const mockObj: Record<string, unknown> = {};

    for (const [key, prop] of Object.entries(jsonSchema.properties)) {
      const enumValue = prop.enum?.[0];
      if (enumValue !== undefined) {
        mockObj[key] = enumValue;
        continue;
      }

      switch (prop.type) {
        case "boolean":
          mockObj[key] = false;
          break;
        case "number":
        case "integer":
          mockObj[key] = 0;
          break;
        case "array":
          mockObj[key] = [];
          break;
        default:
          mockObj[key] = `mock_${key}`;
          break;
      }
    }

    return mockObj;
  }

  return {};
}

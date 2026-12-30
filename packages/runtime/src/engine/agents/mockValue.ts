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
  const jsonSchema = z.toJSONSchema(schema, {
    target: "openapi-3.0",
  }) as JsonSchema;

  return jsonSchema.type === "object" && jsonSchema.properties
    ? mockObject(jsonSchema.properties)
    : {};
}

type JsonSchema = {
  type?: string;
  enum?: unknown[];
  properties?: Record<string, JsonSchema>;
  anyOf?: JsonSchema[];
};

function mockObject(
  properties: Record<string, JsonSchema>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(properties).map(([key, prop]) => [
      key,
      mockProperty(key, prop),
    ]),
  );
}

function mockProperty(key: string, prop: JsonSchema): unknown {
  // an optional field is mocked as present
  const present = prop.anyOf?.find((option) => option.type !== "null");
  if (present) return mockProperty(key, present);
  if (prop.enum?.[0] !== undefined) return prop.enum[0];

  switch (prop.type) {
    case "boolean":
      return false;
    case "number":
    case "integer":
      return 0;
    case "array":
      return [];
    case "object":
      return mockObject(prop.properties ?? {});
    default:
      return `mock_${key}`;
  }
}

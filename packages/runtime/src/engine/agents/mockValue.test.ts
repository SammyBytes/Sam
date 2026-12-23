import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { mockValueFromSchema } from "./mockValue";

describe("mockValueFromSchema", () => {
  test("fills nested objects, so the value satisfies its schema", () => {
    const schema = z.object({
      summary: z.string(),
      place: z.object({
        line: z.number(),
        kind: z.enum(["file", "dir"]),
        inner: z.object({ ok: z.boolean() }),
      }),
    });

    expect(schema.parse(mockValueFromSchema(schema))).toEqual({
      summary: "mock_summary",
      place: { line: 0, kind: "file", inner: { ok: false } },
    });
  });
});

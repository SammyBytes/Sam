import { z } from "zod";

/** One blind case for the property operations of the rewriter. */
export const RewriteCase = z.object({
  name: z.string(),
  source: z.string(),
  op: z.enum(["set", "add", "remove"]),
  kind: z.enum(["agent", "provider"]),
  block: z.string(),
  property: z.string(),
  value: z.string().optional(),
  expect: z.union([z.object({ output: z.string() }), z.object({ refused: z.literal(true) })]),
});
export type RewriteCase = z.infer<typeof RewriteCase>;

import { z } from "zod";
import type { Case as CaseType } from "./types";

const Brand = z.enum(["claude", "opencode", "openai", "openrouter", "groq", "ollama", "generic"]);

const Check = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("node"), id: z.string(), col: z.number(), row: z.number() }),
  z.object({ kind: z.literal("title"), id: z.string(), equals: z.string() }),
  z.object({ kind: z.literal("detail"), id: z.string(), equals: z.string().nullable() }),
  z.object({ kind: z.literal("brand"), id: z.string(), equals: Brand.nullable() }),
  z.object({ kind: z.literal("edge"), source: z.string(), target: z.string(), label: z.string().optional() }),
  z.object({ kind: z.literal("no_edge"), source: z.string(), target: z.string() }),
  z.object({ kind: z.literal("node_count"), equals: z.number() }),
  z.object({ kind: z.literal("edge_count"), equals: z.number() }),
  z.object({ kind: z.literal("unique_cells") }),
  z.object({ kind: z.literal("unique_ids") }),
  z.object({ kind: z.literal("edges_valid") }),
]);

const base = { name: z.string(), note: z.string().optional() };

export const Case = z.discriminatedUnion("fn", [
  z.object({
    ...base,
    fn: z.literal("brandOf"),
    input: z.object({ runner: z.string().optional(), provider: z.string().optional(), model: z.string().optional() }),
    expect: Brand,
  }),
  z.object({ ...base, fn: z.literal("flowsFromAmbiguity"), input: z.string(), expect: z.array(z.string()) }),
  z.object({
    ...base,
    fn: z.literal("parseDiagnostics"),
    input: z.unknown(),
    expect: z.union([z.literal("throws"), z.array(z.object({ severity: z.string(), line: z.number(), column: z.number() }))]),
  }),
  z.object({
    ...base,
    fn: z.literal("parsePlan"),
    input: z.unknown(),
    expect: z.enum(["ok", "throws"]),
    expect_kinds: z.array(z.string()).optional(),
  }),
  z.object({ ...base, fn: z.literal("layoutPlan"), input: z.unknown(), checks: z.array(Check) }),
]);

/** Fails to compile if the schema and the plain types drift apart. */
export const sync = (c: z.infer<typeof Case>): CaseType => c;

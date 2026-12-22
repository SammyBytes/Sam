// The shape of a blind case. Plain types, no dependencies, so the replay test runs
// anywhere `bun test` does. `cases.ts` (zod) validates freshly generated cases against it.
type Brand = "claude" | "opencode" | "openai" | "openrouter" | "groq" | "ollama" | "generic";

export type LayoutCheck =
  | { kind: "node"; id: string; col: number; row: number }
  | { kind: "title"; id: string; equals: string }
  | { kind: "detail"; id: string; equals: string | null }
  | { kind: "brand"; id: string; equals: Brand | null }
  | { kind: "edge"; source: string; target: string; label?: string }
  | { kind: "no_edge"; source: string; target: string }
  | { kind: "node_count"; equals: number }
  | { kind: "edge_count"; equals: number }
  | { kind: "unique_cells" }
  | { kind: "unique_ids" }
  | { kind: "edges_valid" };

type Base = { name: string; note?: string };

export type Case =
  | (Base & { fn: "brandOf"; input: { runner?: string; provider?: string; model?: string }; expect: Brand })
  | (Base & { fn: "flowsFromAmbiguity"; input: string; expect: string[] })
  | (Base & { fn: "parseDiagnostics"; input: unknown; expect: "throws" | { severity: string; line: number; column: number }[] })
  | (Base & { fn: "parsePlan"; input: unknown; expect: "ok" | "throws"; expect_kinds?: string[] })
  | (Base & { fn: "layoutPlan"; input: unknown; checks: LayoutCheck[] });

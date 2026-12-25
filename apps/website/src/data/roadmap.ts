// The plan, with its history. To move a feature, add a revision at the end and one place to every feature.
// Words are in src/i18n/*.ftl: road-<id>-title and road-<id>-text.

/** A version, "later" (decided, no version) or "ideas" (being explored). */
export type Branch = "0.14.0" | "0.15.0" | "0.16.0" | "0.17.0" | "0.18.0" | "later" | "ideas";
export type State = "shipped" | "ready" | "partial" | "planned" | "idea";

export const revisions = [
  { id: "first", date: "2026-12-25" },
  { id: "epic", date: "2026-12-25" },
] as const;

/** Top of the tree first: what is furthest away. */
export const branches: Branch[] = ["ideas", "later", "0.18.0", "0.17.0", "0.16.0", "0.15.0", "0.14.0"];

export type Feature = { id: string; state: State; at: (Branch | null)[]; pr?: number };

const feature = (id: string, state: State, first: Branch | null, epic: Branch, pr?: number): Feature => ({ id, state, at: [first, epic], pr });

export const features: Feature[] = [
  feature("files", "idea", null, "ideas", 246),
  feature("drawings", "idea", null, "ideas", 212),
  feature("native", "idea", null, "ideas", 242),
  feature("sandbox", "idea", "ideas", "ideas", 138),
  feature("zed", "idea", "ideas", "ideas", 107),
  feature("mcp", "planned", "0.18.0", "later", 210),
  feature("keys", "ready", "0.15.0", "0.15.0", 211),
  feature("adapters", "partial", "0.15.0", "0.15.0", 241),
  feature("api", "ready", "0.16.0", "0.15.0", 241),
  feature("approve", "ready", "0.16.0", "0.15.0", 241),
  feature("sensitive", "ready", "0.16.0", "0.15.0", 241),
  feature("serve", "ready", "0.17.0", "0.15.0", 241),
  feature("audit", "ready", "0.18.0", "0.15.0", 241),
  feature("rules", "ready", "0.18.0", "0.15.0", 241),
  feature("flows", "shipped", "0.14.0", "0.14.0"),
  feature("tokens", "shipped", "0.14.0", "0.14.0"),
  feature("antigravity", "shipped", "0.14.0", "0.14.0"),
];

/** What changed for a feature when the plan became revision `n`. */
export const change = (f: Feature, n: number): { kind: "new" } | { kind: "moved"; from: Branch } | null => {
  if (n === 0) return null;
  const before = f.at[n - 1], now = f.at[n];
  if (!now) return null;
  if (!before) return { kind: "new" };
  return before === now ? null : { kind: "moved", from: before };
};

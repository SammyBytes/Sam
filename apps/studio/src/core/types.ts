import { type ProviderId } from "./providers";
import { type Field } from "./schema";

export type Kind = "start" | "agent" | "check" | "if" | "each" | "repeat" | "end" | "code";

export type Condition = { ref: string; op: "true" | "false" | "==" | "!=" | ">" | "<"; value: string };

export type Step = {
  id: string; kind: Kind; name: string; x: number; y: number;
  prompt: string; provider: ProviderId; model: string; budget: number;
  fields: Field[]; command: string; icon: string; writes: string; memory: boolean; cond: Condition; list: string; item: string; rounds: number; result: string;
  /** Tokens it may use in a run; without it, no limit. */
  tokenLimit?: number;
  /** What happens at the limit when nobody takes over: stop (the default) or warn and go on. */
  atLimit?: "stop" | "warn";
  /** "For each": how many go at the same time; without it, one after another. */
  parallel?: number;
  /** A Claude agent that may search and read the web. */
  web?: boolean;
  /** Who takes over at the limit, with a limit of its own. */
  standIn?: { provider: ProviderId; model: string; limit: number; atLimit?: "stop" | "warn" };
  /** The key chosen for this agent; without one it uses the person's usual key. Only counts for the provider it was chosen for. */
  profile?: { of: ProviderId; name: string };
  /** Set aside while the provider cannot do it, and the model used with each provider before. */
  parked?: string; was?: Partial<Record<ProviderId, string>>;
};

export type Link = { from: string; out: string; to: string };

export type Flow = { name: string; steps: Record<string, Step>; links: Link[] };

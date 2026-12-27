import { type ProviderId } from "./providers";
import { type Field } from "./schema";

export type Kind = "start" | "agent" | "check" | "if" | "each" | "repeat" | "approve" | "api" | "end";

export type ApiSettings = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  /** The name of a key Studio keeps (`STUDIO_API_…`); its value is never in the flow. */
  key?: string;
  header?: string;
  body?: { ref: string } | { text: string };
};

export type Condition = { ref: string; op: "true" | "false" | "==" | "!=" | ">" | "<"; value: string };

export type Step = {
  id: string; kind: Kind; name: string; x: number; y: number;
  prompt: string; provider: ProviderId; model: string; budget: number;
  fields: Field[]; command: string; icon: string; writes: string; memory: boolean; cond: Condition; list: string; item: string; rounds: number; result: string; /** Minutes an "ask first" card waits for its answer. */ wait?: number;
  /** Granted to a local agent; only written in a flow with an edition. */
  commands?: boolean; web?: boolean;
  api?: ApiSettings;
  /** MCP tools it may use, each as `server.tool`. */
  mcp?: string[];
  /** Tokens it may use in a run; without it, no limit. */
  tokenLimit?: number;
  /** What happens at the limit when nobody takes over: stop (the default) or warn and go on. */
  atLimit?: "stop" | "warn";
  /** Who takes over at the limit, with a limit of its own. */
  standIn?: { provider: ProviderId; model: string; limit: number; atLimit?: "stop" | "warn" };
  /** The key chosen for this agent; without one it uses the person's usual key. Only counts for the provider it was chosen for. */
  profile?: { of: ProviderId; name: string };
  /** Set aside while the provider cannot do it, and the model used with each provider before. */
  parked?: string; was?: Partial<Record<ProviderId, string>>;
};

export type Link = { from: string; out: string; to: string };

export type Flow = {
  name: string; steps: Record<string, Step>; links: Link[];
  /** The language edition it is written in; flows saved before there was one have none. */
  edition?: "2027";
  /** The MCP servers it declares. */
  servers?: McpServer[];
};

/** Reached by `url` or started by `command`. A `token` is a key Studio keeps; its value is never in the flow. */
export type McpServer = { name: string; url?: string; command?: string; args?: string[]; token?: boolean; tools: string[];
  /** Those of `tools` that change something: no agent is given one. */
  mut?: string[] };

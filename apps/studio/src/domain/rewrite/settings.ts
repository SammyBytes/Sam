// What the panel shows of an agent: its properties in plain words, and how to turn what the person typed back into text.

import { type Block, valueRange } from "./properties";
import { stringLiteral } from "./edit";

/** How an agent runs: through one of sam's local runners, or through a provider (HTTP). The compiler allows different settings for each. */
export type AgentKind = "claude" | "opencode" | "mock" | "provider";

const LOCAL: AgentKind[] = ["claude", "opencode", "mock", "provider"];
const NOT_CLAUDE: AgentKind[] = ["opencode", "mock", "provider"];

/**
 * Settings the panel offers, in the words it uses, and which kinds of agent the compiler accepts them on
 * (checked against the real `sam` by a test, so this cannot drift from the compiler's rules).
 */
export type Group = "model" | "instructions" | "limits";
export const GROUPS: { id: Group; label: string }[] = [{ id: "model", label: "Model" }, { id: "instructions", label: "Instructions" }, { id: "limits", label: "Limits" }];

export const AGENT_SETTINGS: { name: string; label: string; hint: string; kind: "text" | "number" | "long"; group: Group; for: AgentKind[] }[] = [
  { name: "model", label: "Model", hint: "Which model answers", kind: "text", group: "model", for: LOCAL },
  { name: "system_prompt", label: "Instructions", hint: "What the agent is told before each task", kind: "long", group: "instructions", for: LOCAL },
  { name: "timeout", label: "Time limit", hint: "Seconds before it gives up", kind: "number", group: "limits", for: LOCAL },
  { name: "max_turns", label: "Most turns", hint: "How many back-and-forths it may take", kind: "number", group: "limits", for: ["claude"] },
  { name: "max_budget_usd", label: "Most it can spend", hint: "Dollars per call", kind: "number", group: "limits", for: ["claude"] },
  { name: "temperature", label: "Creativity", hint: "0 is steady, higher is looser", kind: "number", group: "model", for: NOT_CLAUDE },
  { name: "max_tokens", label: "Longest answer", hint: "Tokens", kind: "number", group: "limits", for: NOT_CLAUDE },
  { name: "retries", label: "Retries", hint: "How many times to try again", kind: "number", group: "limits", for: NOT_CLAUDE },
];

/** The kind of an agent block: its `runner`, or `provider` when it has a provider instead. */
export function agentKind(source: string, block: Block): AgentKind {
  const runner = block.properties.find((p) => p.name === "runner");
  if (!runner) return "provider";
  const { from, to } = valueRange(source, block, "runner");
  const name = source.slice(from, to).replace(/^"|"$/g, "");
  return name === "claude" || name === "opencode" || name === "mock" ? name : "provider";
}

/** The settings that can be added to an agent of this kind, minus the ones it has. */
export const addable = (kind: AgentKind, has: (name: string) => boolean) => AGENT_SETTINGS.filter((s) => s.for.includes(kind) && !has(s.name));

export type Setting = { name: string; label: string; hint: string; kind: "text" | "number" | "long"; text: string; literal: boolean };

const wordsOf = (name: string): string => name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** The properties of a block as they are in the file: `text` is what to show (a string without its quotes), `literal` that it was a quoted string. */
export function settingsOf(source: string, block: Block): Setting[] {
  return block.properties.map((p) => {
    const { from, to } = valueRange(source, block, p.name);
    const raw = source.slice(from, to);
    const known = AGENT_SETTINGS.find((s) => s.name === p.name);
    const literal = /^"([^"\\]|\\.)*"$/.test(raw);
    return {
      name: p.name,
      label: known?.label ?? wordsOf(p.name),
      hint: known?.hint ?? "",
      kind: known?.kind ?? "text",
      text: literal ? raw.slice(1, -1).replace(/\\n/g, "\n").replace(/\\(["\\])/g, "$1") : raw,
      literal,
    };
  });
}

/** What to write in the file for what the person typed: strings are quoted again, numbers and names go as they are. */
export function valueFor(setting: Pick<Setting, "kind" | "literal">, typed: string): string {
  return setting.kind === "number" || !setting.literal ? typed.trim() : stringLiteral(typed);
}

/** The text of a value a person adds for the first time. */
export const newValue = (name: string, typed: string): string => (AGENT_SETTINGS.find((s) => s.name === name)?.kind === "number" ? typed.trim() : stringLiteral(typed));

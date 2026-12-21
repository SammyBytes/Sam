// What the panel shows of an agent: its properties in plain words, and how to turn what the person typed back into text.

import { type Block, valueRange } from "./properties";
import { stringLiteral } from "./edit";

/** Settings an agent can have, in the words the panel uses. Order is the order they are offered in. */
export const AGENT_SETTINGS: { name: string; label: string; hint: string; kind: "text" | "number" | "long" }[] = [
  { name: "model", label: "Model", hint: "Which model answers", kind: "text" },
  { name: "system_prompt", label: "Instructions", hint: "What the agent is told before each task", kind: "long" },
  { name: "timeout", label: "Time limit", hint: "Seconds before it gives up", kind: "number" },
  { name: "max_turns", label: "Most turns", hint: "How many back-and-forths it may take", kind: "number" },
  { name: "max_budget_usd", label: "Most it can spend", hint: "Dollars per call", kind: "number" },
  { name: "temperature", label: "Creativity", hint: "0 is steady, higher is looser", kind: "number" },
  { name: "max_tokens", label: "Longest answer", hint: "Tokens", kind: "number" },
  { name: "retries", label: "Retries", hint: "How many times to try again", kind: "number" },
];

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

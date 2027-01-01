// What the step panel of a `.sb` knows about reaching a model over HTTP, and what the person has chosen there.
import { createSignal } from "solid-js";
import { providerOf, type ProviderId } from "../core/providers";
import type { Address, Block, Connection } from "../core/sbview/connect";

export type Given = {
  /** The project's folder, where its variables belong. */
  folder: string;
  agent: string;
  /** As it will be written: what is pending, or what the file says. */
  current: Connection | null;
  blocks: Record<string, Block>;
  /** What a local agent loses by answering over HTTP. */
  gives: string[];
};
export type Choice = { url: Address; key: string | null };

export const [given, setGiven] = createSignal<(Given & { choices: Record<string, Choice> }) | null>(null);

export const connect = (what: Given | null): void => void setGiven(what && { ...what, choices: {} });

/** The block a provider is reached by: the agent's own while it stays there. */
export const blockOf = (g: Given, id: ProviderId): string => (g.current && matches(g.current.block, id) ? g.current.block : providerOf(id).block);

/** A block named by hand belongs to "your own server". */
const matches = (block: string, id: ProviderId): boolean => providerOf(id).block === block || (id === "custom" && !BLOCKS.includes(block));
const BLOCKS = ["OpenAI", "OpenRouter", "Groq", "Ollama"];

export function choiceOf(g: Given & { choices: Record<string, Choice> }, id: ProviderId): Choice {
  const block = blockOf(g, id), provider = providerOf(id), known = g.blocks[block];
  return g.choices[block] ?? (known ? { url: known.url, key: known.key } : {
    url: provider.url ? { text: provider.url } : { text: "" },
    key: provider.env.find((v) => v.secret && !v.optional)?.name ?? null,
  });
}

export const choose = (id: ProviderId, patch: Partial<Choice>): void => void setGiven((g) => g && { ...g, choices: { ...g.choices, [blockOf(g, id)]: { ...choiceOf(g, id), ...patch } } });

/** What the file would say, or null while the agent runs on this computer. */
export function wanted(id: ProviderId, model: string): Connection | null {
  const g = given();
  if (!g || providerOf(id).local) return null;
  const block = blockOf(g, id), choice = choiceOf(g, id);
  const same = g.current?.block === block;
  // a model the file takes from a variable stays as it is
  return { block, url: choice.url, key: choice.key, model: same && g.current!.model === null ? null : model, strict: Boolean(providerOf(id).strict) };
}

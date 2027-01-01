// What the step panel of a `.sb` knows about reaching a model over HTTP, and what the person has chosen there.
import { createSignal } from "solid-js";
import { providerOf, type Model, type ProviderId } from "../core/providers";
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
/** `modelEnv` is set when the model comes from a variable rather than from what is picked or typed. */
export type Choice = { url: Address; key: string | null; modelEnv: string | null };

export const [given, setGiven] = createSignal<(Given & { choices: Record<string, Choice> }) | null>(null);

export const connect = (what: Given | null): void => void setGiven(what && { ...what, choices: {} });

/** What each provider's service said it has, once asked. */
const [listed, setListed] = createSignal<Partial<Record<ProviderId, string[]>>>({});
export const list = (id: ProviderId, ids: string[]): void => void setListed((all) => ({ ...all, [id]: ids }));

/** The models to offer: what the service listed, the known ones first with their names, or the known ones until asked. */
export function modelsOf(id: ProviderId): Model[] {
  // the stand-in for a server of one's own is not a model anybody has
  const known = providerOf(id).models.filter((m) => !given() || m.id !== "mi-modelo"), found = listed()[id];
  if (!found?.length) return known;
  const named = known.filter((m) => found.includes(m.id));
  return [...named, ...found.filter((name) => !named.some((m) => m.id === name)).map((name) => ({ id: name, short: name.split("/").pop()!, label: "" }))];
}

/** The block a provider is reached by: the agent's own while it stays there. */
export const blockOf = (g: Given, id: ProviderId): string => (g.current && matches(g.current.block, id) ? g.current.block : providerOf(id).block);

/** A block named by hand belongs to "your own server". */
const matches = (block: string, id: ProviderId): boolean => providerOf(id).block === block || (id === "custom" && !BLOCKS.includes(block));
const BLOCKS = ["OpenAI", "OpenRouter", "Groq", "Ollama"];

export function choiceOf(g: Given & { choices: Record<string, Choice> }, id: ProviderId): Choice {
  const block = blockOf(g, id), provider = providerOf(id), known = g.blocks[block];
  const model = g.current?.block === block ? g.current.model : null;
  const modelEnv = model && typeof model !== "string" ? model.env : null;
  return g.choices[block] ?? (known ? { url: known.url, key: known.key, modelEnv } : {
    url: provider.url ? { text: provider.url } : { text: "" },
    key: provider.env.find((v) => v.secret && !v.optional)?.name ?? null,
    modelEnv,
  });
}

export const choose = (id: ProviderId, patch: Partial<Choice>): void => void setGiven((g) => g && { ...g, choices: { ...g.choices, [blockOf(g, id)]: { ...choiceOf(g, id), ...patch } } });

/** What the file would say, or null while the agent runs on this computer. */
export function wanted(id: ProviderId, model: string): Connection | null {
  const g = given();
  if (!g || providerOf(id).local) return null;
  const block = blockOf(g, id), choice = choiceOf(g, id);
  return { block, url: choice.url, key: choice.key, model: choice.modelEnv === null ? model : { env: choice.modelEnv }, strict: Boolean(providerOf(id).strict) };
}

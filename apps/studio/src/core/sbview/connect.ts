// How an agent reaches a model over HTTP: its `provider` block and what a local agent has to give up to use one.

import { put, type At, type Cut } from "./props";

type Ast = { type: string; [key: string]: any };

/** An address written in the file, or the name of the variable that holds it. */
export type Address = { text: string } | { env: string };

/** `model` is an id, or the variable that holds it; null when the file says none. `key` is a variable, never a key. */
export type Connection = { block: string; url: Address; key: string | null; model: string | { env: string } | null; strict: boolean };

/** What only a local agent may say; an agent with a `provider` is refused with any of them. A test holds this to `sam check`. */
export const LOCAL_ONLY = ["workspace", "capabilities", "permissions", "permission_mode", "max_turns", "fallback_model", "allowed_tools", "disallowed_tools", "max_budget_usd", "bare"];

const declared = (program: Ast, type: string, name: string): Ast | undefined => (program.body as Ast[]).find((d) => d.type === type && d.name === name);
const property = (d: Ast | undefined, name: string): Ast | undefined => d?.properties?.find((p: Ast) => p.name === name);
const address = (value: Ast | undefined): Address | null => (!value ? null : value.type === "EnvLiteral" ? { env: String(value.value) } : { text: String(value.value) });
const said = (to: Address) => ("env" in to ? `env(${JSON.stringify(to.env)})` : JSON.stringify(to.text));

export type Block = { url: Address; key: string | null; /** The agents that reach a model through it. */ users: string[] };

export function blocksOf(program: Ast): Record<string, Block> {
  const agents = (program.body as Ast[]).filter((d) => d.type === "AgentDeclaration");
  return Object.fromEntries((program.body as Ast[]).filter((d) => d.type === "ProviderDeclaration").map((d) => {
    const key = property(d, "api_key")?.value;
    return [d.name, { url: address(property(d, "base_url")?.value) ?? { text: "" }, key: key?.type === "EnvLiteral" ? String(key.value) : null, users: agents.filter((a) => property(a, "provider")?.value.value === d.name).map((a) => a.name as string) }];
  }));
}

/** What the agent says today, or null when it runs on this computer. */
export function connectionOf(program: Ast, name: string): Connection | null {
  const agent = declared(program, "AgentDeclaration", name);
  const block = property(agent, "provider")?.value.value as string | undefined;
  if (!block) return null;
  const found = blocksOf(program)[block];
  if (!found) return null;
  const model = property(agent, "model")?.value;
  return { block, url: found.url, key: found.key, model: !model ? null : model.type === "EnvLiteral" ? { env: String(model.value) } : String(model.value), strict: property(declared(program, "ProviderDeclaration", block), "strict_schema")?.value.value === true };
}

/** What the agent gives up by answering over HTTP. */
export const givenUp = (program: Ast, name: string): string[] => LOCAL_ONLY.filter((key) => property(declared(program, "AgentDeclaration", name), key));

/** The cuts that make the agent use `want`, creating or rewriting its provider block. */
export function rewriteConnection(source: string, program: Ast, name: string, want: Connection, at: At): Cut[] {
  const agent = declared(program, "AgentDeclaration", name);
  const empty = (to: Address) => ("text" in to ? !to.text.trim() : !to.env);
  // without an address or a model it would not run
  if (!agent || !want.block || empty(want.url) || (want.model !== null && empty(typeof want.model === "string" ? { text: want.model } : want.model))) return [];
  const cuts: Cut[] = [];
  const key = want.key ? `api_key: env(${JSON.stringify(want.key)})` : "";
  const block = declared(program, "ProviderDeclaration", want.block);
  if (block) {
    const url = property(block, "base_url")!, old = property(block, "api_key");
    const now = blocksOf(program)[want.block]!;
    const moved = said(now.url) !== said(want.url);
    // a literal key is only replaced by a variable chosen for it, never dropped on its own
    const rekeyed = want.key !== now.key;
    const added = rekeyed && !old && key ? `,\n  ${key}` : "";
    if (moved || added) cuts.push(put(source, url.span, `base_url: ${said(want.url)}${added}`, at));
    if (rekeyed && old) cuts.push(put(source, old.span, key, at));
  } else {
    const first = (program.body as Ast[])[0]!;
    const start = source.lastIndexOf("\n", at(first.span.start)) + 1;
    const lines = ['protocol: "openai-compatible"', `base_url: ${said(want.url)}`, ...(key ? [key] : []), ...(want.strict ? ["strict_schema: true"] : [])];
    cuts.push({ from: start, to: start, text: `provider ${want.block} {\n  ${lines.join(",\n  ")}\n}\n\n` });
  }

  const model = property(agent, "model");
  const text = want.model === null ? "" : `model: ${said(typeof want.model === "string" ? { text: want.model } : want.model)}`;
  const runner = property(agent, "runner"), provider = property(agent, "provider");
  const target = runner ?? provider;
  if (!target) return [];
  // what has no model yet gets one beside its provider, so no two cuts meet
  const head = [...(runner || provider!.value.value !== want.block ? [`provider: ${want.block}`] : [])];
  if (!model && text) head.push(text);
  if (head.length) cuts.push(put(source, target.span, !runner && provider!.value.value === want.block ? `provider: ${want.block},\n  ${text}` : head.join(",\n  "), at));
  if (model && text && source.slice(at(model.span.start), at(model.span.end)) !== text) cuts.push(put(source, model.span, text, at));
  if (runner) for (const drop of LOCAL_ONLY) {
    const found = property(agent, drop);
    if (found) cuts.push(put(source, found.span, "", at));
  }
  return cuts;
}

/** Where each variable of the file ends up: the address a key is sent to, or the field that reads it. */
export function destinations(program: Ast): { env: string; to: string; credential: boolean }[] {
  const out: { env: string; to: string; credential: boolean }[] = [];
  const at = (value: any): string => (value === undefined ? "" : typeof value === "string" ? value : value.type === "EnvLiteral" ? `env(${value.value})` : String(value.value));
  const add = (value: any, to: string, credential: boolean) => {
    if (value?.type === "EnvLiteral") out.push({ env: String(value.value), to, credential });
  };
  for (const d of program.body as Ast[]) {
    if (d.type === "ProviderDeclaration") {
      add(property(d, "api_key")?.value, at(property(d, "base_url")?.value), true);
      add(property(d, "base_url")?.value, d.name, false);
    } else if (d.type === "ApiDeclaration") {
      add(d.token, at(d.baseUrl), true);
      add(d.baseUrl, d.name, false);
    } else if (d.type === "McpDeclaration") {
      const to = d.url ?? [d.command, ...(d.args ?? [])].join(" ");
      for (const name of [d.token, ...(d.env ?? [])]) if (name) out.push({ env: name, to, credential: true });
    } else if (d.type === "AgentDeclaration") {
      for (const p of d.properties ?? []) add(p.value, `${d.name} · ${p.name}`, false);
    }
  }
  return out;
}

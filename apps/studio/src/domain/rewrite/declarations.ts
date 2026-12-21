// Add or remove whole declarations (here: providers) in a `.sb` file, editing only the lines they occupy.

import { type Edit, RewriteError, lineEnding, offsets } from "./edit";
import type { Block } from "./properties";

type Ast = { body: Block[] };

/** Providers Studio knows how to write: sam's own `openai-compatible` protocol with the keys read from the environment. */
export const PROVIDER_PRESETS = ["OpenAI", "Groq", "OpenRouter"] as const;
export type ProviderPreset = (typeof PROVIDER_PRESETS)[number];

/** The text of a provider declaration; its keys are read from `<NAME>_BASE_URL` and `<NAME>_API_KEY`, never written in the file. */
export function providerText(name: string, eol = "\n"): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new RewriteError("A provider name uses letters, numbers and underscores, and starts with a letter.");
  const env = name.toUpperCase();
  return [`provider ${name} {`, `  protocol: "openai-compatible",`, `  base_url: env("${env}_BASE_URL"),`, `  api_key: env("${env}_API_KEY"),`, `  strict_schema: true`, `}`].join(eol);
}

/** The names of the providers the file declares. */
export const providerNames = (ast: Ast): string[] => ast.body.filter((n) => n.type === "ProviderDeclaration").map((n) => n.name);

/** How many agents call this provider. */
export function providerUses(source: string, ast: Ast, name: string): number {
  return ast.body.filter((n) => n.type === "AgentDeclaration").filter((agent) => agent.properties.some((p) => p.name === "provider" && isProvider(source, agent, name))).length;
}

function isProvider(source: string, agent: Block, name: string): boolean {
  const p = agent.properties.find((x) => x.name === "provider")!;
  const at = offsets(source);
  return /^[A-Za-z_]\w*/.exec(source.slice(source.indexOf(":", at(p.span.start)) + 1).trimStart())?.[0] === name;
}

/** Adds a provider declaration before the first agent (so providers stay together at the top). Nothing when it is declared already. */
export function addProvider(source: string, ast: Ast, name: string): Edit[] {
  if (providerNames(ast).includes(name)) return [];
  const eol = lineEnding(source);
  const anchor = ast.body.find((n) => n.type === "AgentDeclaration") ?? ast.body.find((n) => n.type === "FlowDeclaration");
  if (!anchor) throw new RewriteError("Cannot tell where to add the provider.");
  const at = offsets(source)(anchor.span.start);
  const lineStart = source.lastIndexOf("\n", at - 1) + 1;
  return [{ from: lineStart, to: lineStart, text: `${providerText(name, eol)}${eol}${eol}` }];
}

/** Removes a provider declaration with its lines and the blank line after it. */
export function removeProvider(source: string, ast: Ast, name: string): Edit[] {
  const node = ast.body.find((n) => n.type === "ProviderDeclaration" && n.name === name);
  if (!node) return [];
  const at = offsets(source);
  const from = source.lastIndexOf("\n", at(node.span.start) - 1) + 1;
  let to = source.indexOf("\n", at(node.span.end));
  to = to < 0 ? source.length : to + 1;
  const blank = /^[ \t]*\r?\n/.exec(source.slice(to));
  return [{ from, to: to + (blank?.[0].length ?? 0), text: "" }];
}

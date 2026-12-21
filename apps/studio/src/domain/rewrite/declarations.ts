// Add or remove whole declarations (here: providers) in a `.sb` file, editing only the lines they occupy.

import { type Edit, type Span, RewriteError, lineEnding, offsets } from "./edit";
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

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Why a name cannot be used for an agent, or null when it can. */
export function agentNameProblem(ast: Ast, name: string, except?: string): string | null {
  if (!NAME.test(name)) return "Use letters, numbers and underscores, starting with a letter (no spaces or accents).";
  const used = ast.body.some((n) => n.name === name && n.name !== except && ["AgentDeclaration", "CheckDeclaration", "ProviderDeclaration", "SchemaDeclaration", "FlowDeclaration"].includes(n.type));
  return used ? `"${name}" is already used in this file.` : null;
}

/** Declares a new agent that runs Claude Code on this computer (with a time, turns and money limit), placed after the last agent (or before the first flow). */
export function addAgent(source: string, ast: Ast, name: string): Edit[] {
  const problem = agentNameProblem(ast, name);
  if (problem) throw new RewriteError(problem);
  const eol = lineEnding(source);
  const at = offsets(source);
  const lastAgent = [...ast.body].reverse().find((n) => n.type === "AgentDeclaration");
  // Every agent starts with limits, because a model that runs too long or too often costs money.
  const text = [`agent ${name} {`, `  runner: claude,`, `  workspace: ".",`, `  timeout: 300,`, `  max_turns: 8,`, `  max_budget_usd: 0.5`, `}`].join(eol);
  if (lastAgent) {
    const nl = source.indexOf("\n", at(lastAgent.span.end));
    const to = nl < 0 ? source.length : nl + 1;
    return [{ from: to, to, text: nl < 0 ? `${eol}${eol}${text}${eol}` : `${eol}${text}${eol}` }];
  }
  const flow = ast.body.find((n) => n.type === "FlowDeclaration");
  if (!flow) throw new RewriteError("Cannot tell where to add the agent.");
  const from = source.lastIndexOf("\n", at(flow.span.start) - 1) + 1;
  return [{ from, to: from, text: `${text}${eol}${eol}` }];
}

type Use = { type?: string; agentName?: string; agentSpan?: Span; [key: string]: unknown };

/** Renames an agent: its declaration and every `use` of it, and nothing else. */
export function renameAgent(source: string, ast: Ast, from: string, to: string): Edit[] {
  if (from === to) return [];
  const problem = agentNameProblem(ast, to, from);
  if (problem) throw new RewriteError(problem);
  const decl = ast.body.find((n) => n.type === "AgentDeclaration" && n.name === from) as (Block & { nameSpan?: Span }) | undefined;
  if (!decl?.nameSpan) throw new RewriteError("Cannot find that agent in the file any more.");
  const at = offsets(source);
  const edits: Edit[] = [{ from: at(decl.nameSpan.start), to: at(decl.nameSpan.end), text: to }];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node !== "object" || node === null) return;
    const use = node as Use;
    if (use.type === "UseExpression" && use.agentName === from && use.agentSpan) edits.push({ from: at(use.agentSpan.start), to: at(use.agentSpan.end), text: to });
    Object.values(use).forEach(walk);
  };
  walk(ast.body.filter((n) => n.type === "FlowDeclaration"));
  return edits;
}

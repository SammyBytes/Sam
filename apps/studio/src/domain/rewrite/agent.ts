// Change HOW an agent runs: through one of sam's local runners, or through a provider. The compiler allows different
// properties for each, so switching also drops the ones the new way does not accept and adds the ones it needs.

import { type Edit, RewriteError, indentAt, lineEnding, offsets, stringLiteral } from "./edit";
import { addProvider, providerUses, removeProvider } from "./declarations";
import { type Block, findBlock, setProperty, valueRange } from "./properties";
import { agentKind } from "./settings";

export type Target = { kind: "runner"; runner: "claude" | "opencode" | "mock" } | { kind: "provider"; provider: string; model: string };

const CLAUDE_ONLY = new Set(["max_turns", "max_budget_usd", "permission_mode", "fallback_model", "allowed_tools", "disallowed_tools", "bare", "permissions"]);
const NOT_CLAUDE = new Set(["temperature", "max_tokens", "retries"]);

/** Whether the new way of running leaves this property out (the ones it needs are written again). */
function leaves(name: string, to: Target): boolean {
  if (name === "runner" || name === "provider" || name === "workspace") return true;
  if (to.kind === "provider") return name === "capabilities" || CLAUDE_ONLY.has(name);
  return to.runner === "claude" ? NOT_CLAUDE.has(name) : CLAUDE_ONLY.has(name);
}

/**
 * The edits that make an agent run the new way: its `runner`/`provider` (and the properties that only went with the
 * old way) are replaced by what the new way needs. Everything else stays exactly as written, comments included.
 */
export function switchAgent(source: string, block: Block, to: Target): Edit[] {
  const at = offsets(source);
  const eol = lineEnding(source);
  const indent = indentAt(source, at(block.properties[0]!.span.start));
  const written =
    to.kind === "runner"
      ? [`runner: ${to.runner}`, `workspace: "."`]
      : [`provider: ${to.provider}`, ...(block.properties.some((p) => p.name === "model") ? [] : [`model: ${stringLiteral(to.model)}`])];

  const ranges = block.properties
    .filter((p) => leaves(p.name, to))
    .map((p) => {
      const start = at(p.span.start);
      const from = source.lastIndexOf("\n", start - 1) + 1;
      const end = valueRange(source, block, p.name).to;
      const nl = source.indexOf("\n", end);
      if (source.slice(from, start).trim() !== "") throw new RewriteError("This agent is written on one line, so it cannot be switched without rewriting it.");
      return { from, to: nl < 0 ? source.length : nl + 1 };
    })
    .sort((a, b) => a.from - b.from);
  if (ranges.length === 0) throw new RewriteError("Cannot tell how this agent runs now.");
  const text = written.map((line) => `${indent}${line},${eol}`).join("");
  return ranges.map((range, i) => ({ ...range, text: i === 0 ? text : "" }));
}

/**
 * Changes how the agent called `name` runs, keeping the file valid: a provider it starts to use is declared if the
 * file does not have it yet, and a provider nobody uses any more is removed (sam refuses a provider that no agent uses).
 */
export function changeHowItRuns(source: string, ast: { body: Block[] }, name: string, to: Target): Edit[] {
  const block = findBlock(ast, "agent", name);
  const from = agentKind(source, block);
  const before = block.properties.some((p) => p.name === "provider") ? providerNameOf(source, block) : null;
  const switching =
    to.kind === "provider" && from === "provider"
      ? to.provider === before ? [] : setProperty(source, block, "provider", to.provider)
      : to.kind === "runner" && from === to.runner ? [] : switchAgent(source, block, to);
  const adds = to.kind === "provider" ? addProvider(source, ast, to.provider) : [];
  const leaves = before !== null && !(to.kind === "provider" && to.provider === before) && providerUses(source, ast, before) === 1 ? removeProvider(source, ast, before) : [];
  return [...switching, ...adds, ...leaves];
}

function providerNameOf(source: string, block: Block): string {
  const { from, to } = valueRange(source, block, "provider");
  return source.slice(from, to);
}

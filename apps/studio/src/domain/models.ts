// Models offered as suggestions in the panel. This list is Studio's own (sam accepts any model name its provider
// does), so it is kept here to be updated as models come and go; a name typed by hand is always accepted.

import type { AgentKind } from "./rewrite/settings";

const CLAUDE = ["sonnet", "opus", "haiku", "claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"];
const OPENAI = ["gpt-5", "gpt-5-mini", "gpt-5-nano", "gpt-4.1"];
const GROQ = ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
const OPENROUTER = ["anthropic/claude-sonnet-5-5", "openai/gpt-5", "google/gemini-2.5-pro", "meta-llama/llama-3.3-70b-instruct"];

/** Up to six model names that fit this agent: the Claude runner's own names, or those of its provider (by the provider's name). */
export function modelSuggestions(kind: AgentKind, provider: string): string[] {
  if (kind === "claude") return CLAUDE;
  if (kind !== "provider") return [];
  const name = provider.toLowerCase();
  if (name.includes("groq")) return GROQ;
  if (name.includes("openrouter")) return OPENROUTER;
  if (name.includes("anthropic") || name.includes("claude")) return CLAUDE.slice(3);
  if (name.includes("openai")) return OPENAI;
  return [...OPENAI.slice(0, 2), ...GROQ.slice(0, 2), ...CLAUDE.slice(3, 5)];
}

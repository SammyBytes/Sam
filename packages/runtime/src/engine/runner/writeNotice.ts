/**
 * Tells a writing agent where it may write. Sam enforces `allow_paths` after the work is done, so an agent that was
 * never told can only guess, and one wrong file discards the whole call.
 */
import type { LocalAgentConfig } from "../agents/agentConfig";

export function withWriteNotice(agent: LocalAgentConfig, prompt: string): string {
  if (!agent.allowWrites || !agent.allowPaths) return prompt;
  return [
    prompt,
    "",
    "Sam, the program running you: you may only create, change or delete files matching these paths.",
    agent.allowPaths,
    "A change anywhere else is refused and your whole work is discarded. Secrets and agent configuration files are refused even when they match.",
  ].join("\n");
}

import { z } from "zod";
import type { IAgentStrategy } from "./agentStrategy";
import type { AgentConfig } from "../../engine/agents/agentConfig";
import type { RunnerUsage } from "../../usage/usage";

/** What `permissions` can grant. Tool servers never: nothing checks afterwards what one did. */
const COMMANDS = ["command(*)"];
const WEB = ["execute_url(*)", "read_url(*)"];

interface Envelope {
  status?: string;
  response?: string;
  error?: string;
  structured_output?: unknown;
  denied_actions?: { action?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number; thinking_tokens?: number; cache_read_tokens?: number };
}

function envelope(raw: string): Envelope | undefined {
  try {
    const parsed: unknown = JSON.parse(raw.trim());
    return parsed && typeof parsed === "object" && "status" in parsed ? (parsed as Envelope) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Runs an agent with the Antigravity CLI (`agy`, 1.6 or later) in print mode.
 *
 * @remarks
 * What the agent may do is said with `--settings`, which holds for this run only and replaces the person's allow list,
 * so nothing they allowed for themselves carries over. A deny rule wins over everything else. The mode is always
 * `accept-edits`: `--mode plan` writes an implementation plan instead of answering, so "only proposes" is a deny rule
 * on writing. Outside the workspace `agy` asks before writing, and there is nobody to answer.
 */
export class AntigravityStrategy implements IAgentStrategy {
  getBinaryName(): string {
    return "agy";
  }

  buildArgs(agent: AgentConfig, inputPrompt: string, schema?: z.ZodTypeAny): string[] {
    const writes = "runner" in agent && agent.permissionMode === "acceptEdits" && agent.allowWrites === true;
    const commands = "runner" in agent && agent.allowCommands === true;
    const web = "runner" in agent && agent.allowWeb === true;
    const allow = [...(commands ? COMMANDS : []), ...(web ? WEB : [])];
    const deny = ["mcp(*)", ...(commands ? [] : COMMANDS), ...(web ? [] : WEB), ...(writes ? [] : ["write_file(*)"])];
    const settings = { permissions: { allow, deny } };
    const args = ["--mode", "accept-edits", "--settings", JSON.stringify(settings), "--output-format", "json", "--disable-slash-commands", "--no-server"];

    if (agent.model) args.push("--model", agent.model);
    if (agent.reasoningEffort) args.push("--effort", agent.reasoningEffort);
    if (schema) args.push("--json-schema", JSON.stringify(z.toJSONSchema(schema, { target: "draft-7" })));

    // there is no flag for a system prompt
    args.push("--print", agent.systemPrompt ? `System instructions:\n${agent.systemPrompt}\n\n${inputPrompt}` : inputPrompt);
    return args;
  }

  extractOutput(rawStdout: string): string {
    const found = envelope(rawStdout);
    if (!found) return rawStdout.trim();
    if (found.status !== "SUCCESS") throw new Error(`Antigravity reported an error: ${found.error ?? found.status}`);
    if (found.structured_output !== undefined) return JSON.stringify(found.structured_output);
    const answer = (found.response ?? "").trim();
    // a refused tool still ends in SUCCESS, with nothing to show for it
    if (!answer && found.denied_actions?.length) {
      throw new Error(`Antigravity was refused '${found.denied_actions.map((denied) => denied.action).join(", ")}' and answered nothing.`);
    }
    return answer;
  }

  extractUsage(rawStdout: string): RunnerUsage | undefined {
    const usage = envelope(rawStdout)?.usage;
    if (!usage) return undefined;
    // `agy` counts the cached tokens inside the input and the thinking inside the output; Sam keeps them apart
    const cached = usage.cache_read_tokens ?? 0;
    const thinking = usage.thinking_tokens ?? 0;
    return {
      inputTokens: Math.max(0, (usage.input_tokens ?? 0) - cached),
      outputTokens: Math.max(0, (usage.output_tokens ?? 0) - thinking),
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
      reasoningTokens: thinking,
      costUsd: null,
      source: "reported",
    };
  }
}

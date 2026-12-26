import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { CLAUDE_COMMAND_TOOLS, CLAUDE_NEVER_TOOLS, CLAUDE_WEB_TOOLS } from "@sam-lang/spec";
import { z } from "zod";
import type { IAgentStrategy } from "./agentStrategy";
import type { AgentConfig } from "../../engine/agents/agentConfig";
import type { RunnerUsage } from "../../usage/usage";

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * On Windows, the npm install puts a `claude.cmd` shim first on PATH. Bun
 * refuses to pass arguments containing cmd special characters to .cmd files,
 * and the structured-output JSON schema always contains them. Run the native
 * binary the shim wraps instead.
 */
function resolveClaudeBinary(): string {
  if (process.platform !== "win32") return "claude";

  const found = Bun.which("claude");
  if (!found || !/\.(cmd|bat)$/i.test(found)) return "claude";

  const native = join(
    dirname(found),
    "node_modules",
    "@anthropic-ai",
    "claude-code",
    "bin",
    "claude.exe",
  );
  return existsSync(native) ? native : "claude";
}

/** The `result` object the CLI prints: alone on stdout, or after stderr text when the process failed. */
function resultEnvelope(raw: string): Record<string, unknown> | undefined {
  const text = raw.trim();
  for (const candidate of [text, ...text.split("\n").reverse()]) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && (parsed as { type?: unknown }).type === "result") {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // not this line
    }
  }
  return undefined;
}

/**
 * Runs an agent with the Claude Code CLI in non-interactive print mode.
 *
 * The prompt is passed as a positional argument and the optional system prompt
 * is appended to Claude Code's built-in system prompt, so tool guidance and
 * safety instructions stay intact. When a schema is present, Sam asks Claude
 * Code for structured output and extracts the validated object from the JSON
 * result envelope.
 */
export class ClaudeStrategy implements IAgentStrategy {
  readonly ownCredentials = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"] as const;

  getBinaryName(): string {
    return resolveClaudeBinary();
  }

  buildArgs(
    agent: AgentConfig,
    inputPrompt: string,
    schema?: z.ZodTypeAny,
  ): string[] {
    const args = ["-p"];

    if (agent.model) {
      args.push("--model", agent.model);
    }

    if (agent.systemPrompt) {
      args.push("--append-system-prompt", agent.systemPrompt);
    }

    if (agent.reasoningEffort) {
      args.push("--effort", agent.reasoningEffort);
    }

    // Read-only unless the agent declared a write-capable mode. The compiler
    // only emits a mode when the source sets one, so this is the single place
    // that owns the default.
    if ("runner" in agent) {
      args.push("--permission-mode", agent.permissionMode ?? "plan");
    }

    if ("maxTurns" in agent && agent.maxTurns !== undefined) {
      args.push("--max-turns", String(agent.maxTurns));
    }

    if ("fallbackModel" in agent && agent.fallbackModel) {
      args.push("--fallback-model", agent.fallbackModel);
    }

    if ("allowedTools" in agent && agent.allowedTools) {
      for (const tool of splitList(agent.allowedTools)) {
        args.push("--allowedTools", tool);
      }
    }

    if ("disallowedTools" in agent && agent.disallowedTools) {
      for (const tool of splitList(agent.disallowedTools)) {
        args.push("--disallowedTools", tool);
      }
    }

    // said on every call: otherwise what this machine allows would decide
    if ("runner" in agent) {
      for (const tool of CLAUDE_NEVER_TOOLS) args.push("--disallowedTools", tool);
      const listed = splitList(agent.allowedTools ?? "").map((entry) => entry.split("(")[0]!.trim());
      for (const [tools, granted] of [[CLAUDE_COMMAND_TOOLS, agent.allowCommands], [CLAUDE_WEB_TOOLS, agent.allowWeb]] as const) {
        // left out: edition 2026, where Claude Code and this machine's settings decide
        if (granted === undefined) continue;
        if (!granted) for (const tool of tools) args.push("--disallowedTools", tool);
        // `Bash(git *)` in `allowed_tools` stays as narrow as it was written
        else if (!tools.some((tool) => listed.includes(tool))) for (const tool of tools) args.push("--allowedTools", tool);
      }
    }

    if ("maxBudgetUsd" in agent && agent.maxBudgetUsd !== undefined) {
      args.push("--max-budget-usd", String(agent.maxBudgetUsd));
    }

    if ("bare" in agent && agent.bare) {
      args.push("--bare");
    }

    // Sam's own filter is the one server, and its tools are the ones granted. Not last: both flags take a list.
    if ("runner" in agent && agent.mcp) {
      for (const tool of agent.mcp.toolNames) args.push("--allowedTools", tool);
      args.push("--mcp-config", agent.mcp.configPath);
    }

    // Only the servers Sam passes, never the ones configured on this machine.
    args.push("--strict-mcp-config");

    // Sam never resumes sessions, so do not leave transcripts behind.
    args.push("--no-session-persistence");

    // Always request the JSON envelope so extractOutput never has to guess
    // whether stdout is plain text or an envelope.
    args.push("--output-format", "json");

    if (schema) {
      const jsonSchema = z.toJSONSchema(schema, { target: "draft-7" });
      args.push("--json-schema", JSON.stringify(jsonSchema));
    }

    args.push(inputPrompt);
    return args;
  }

  detectBudgetExhaustion(
    rawOutput: string,
  ): { budgetUsd?: number } | undefined {
    // the envelope's own verdict: an answer may well mention the error by name
    const envelope = resultEnvelope(rawOutput);
    if (envelope?.subtype !== "error_max_budget_usd") return undefined;
    const budget = envelope.max_budget_usd;
    return typeof budget === "number" ? { budgetUsd: budget } : {};
  }

  extractUsage(rawStdout: string): RunnerUsage | undefined {
    const envelope = resultEnvelope(rawStdout);
    if (!envelope) return undefined;

    const usage =
      envelope.usage && typeof envelope.usage === "object"
        ? (envelope.usage as Record<string, unknown>)
        : undefined;

    const number = (value: unknown): number =>
      typeof value === "number" && Number.isFinite(value) ? value : 0;

    const costUsd =
      typeof envelope.total_cost_usd === "number" &&
      Number.isFinite(envelope.total_cost_usd)
        ? envelope.total_cost_usd
        : null;

    if (!usage && costUsd === null) return undefined;

    return {
      inputTokens: number(usage?.input_tokens),
      outputTokens: number(usage?.output_tokens),
      cacheReadTokens: number(usage?.cache_read_input_tokens),
      cacheWriteTokens: number(usage?.cache_creation_input_tokens),
      reasoningTokens: 0,
      costUsd,
      source: "reported",
    };
  }

  extractOutput(rawStdout: string): string {
    const trimmed = rawStdout.trim();
    if (!trimmed) return trimmed;

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return trimmed;
    }

    if (!parsed || typeof parsed !== "object") return trimmed;

    const envelope = parsed as Record<string, unknown>;

    // Only treat the output as an envelope when it is one. Plain text that
    // happens to be JSON (for example {"result": "..."}) passes through.
    if (envelope.type !== "result") return trimmed;

    if (envelope.structured_output !== undefined) {
      return JSON.stringify(envelope.structured_output);
    }

    if (typeof envelope.result === "string") {
      if (envelope.is_error === true) {
        throw new Error(`Claude Code reported an error: ${envelope.result}`);
      }
      return envelope.result.trim();
    }

    return trimmed;
  }
}

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { AgentActivity, IAgentStrategy } from "./agentStrategy";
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
const short = (text: string): string => (text.length > 500 ? `${text.slice(0, 500)}…` : text);

/** The envelope: the whole output, or in a stream the last line that is a result, wherever its `type` sits. */
function resultLine(raw: string): string {
  const trimmed = raw.trim();
  const found = trimmed.split("\n").findLast((line) => {
    if (!line.includes('"result"')) return false;
    try {
      return (JSON.parse(line) as { type?: unknown } | null)?.type === "result";
    } catch {
      return false;
    }
  });
  return found ?? trimmed;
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
      // Claude Code leaves Glob and Grep out unless asked, and in `dontAsk` it refuses most shell commands: with
      // these it can still look around. Named in `--tools`, not allowed: outside the folder they are refused.
      if (agent.permissionMode === "dontAsk") {
        const extra = splitList(agent.allowedTools ?? "").map((tool) => tool.split("(")[0]!);
        args.push("--tools", [...new Set(["Bash", "Read", "Edit", "Write", "Glob", "Grep", "WebFetch", "WebSearch", ...extra])].join(","));
      }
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

    if ("maxBudgetUsd" in agent && agent.maxBudgetUsd !== undefined) {
      args.push("--max-budget-usd", String(agent.maxBudgetUsd));
    }

    if ("bare" in agent && agent.bare) {
      args.push("--bare");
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

  streamArgs(args: string[]): string[] {
    const at = args.indexOf("--output-format");
    // Claude Code asks for `--verbose` with this format
    return at < 0 ? args : [...args.slice(0, at), "--verbose", "--output-format", "stream-json", ...args.slice(at + 2)];
  }

  activity(line: string): AgentActivity[] {
    let event: { type?: unknown; message?: { content?: unknown } };
    try {
      event = JSON.parse(line) as typeof event;
    } catch {
      return [];
    }
    // only what the model says and does: tool results hold the files it read
    if (event?.type !== "assistant" || !Array.isArray(event.message?.content)) return [];
    return (event.message.content as Record<string, unknown>[]).flatMap((block): AgentActivity[] => {
      if (block.type === "text" && block.text) return [{ kind: "text", text: short(String(block.text)) }];
      if (block.type === "thinking" && block.thinking) return [{ kind: "thinking", text: short(String(block.thinking)) }];
      // the structured answer is the result itself, shown when the step ends
      if (block.type !== "tool_use" || block.name === "StructuredOutput") return [];
      const input = (block.input ?? {}) as Record<string, unknown>;
      const on = input.file_path ?? input.path ?? input.pattern ?? input.command ?? input.url ?? input.query;
      return [{ kind: "tool", text: short(on === undefined ? String(block.name) : `${String(block.name)} ${String(on)}`) }];
    });
  }

  detectBudgetExhaustion(
    output: string,
  ): { budgetUsd?: number } | undefined {
    // in a stream only the result speaks: a file the agent read may name the same error
    const rawOutput = resultLine(output);
    if (!rawOutput.includes("error_max_budget_usd")) {
      return undefined;
    }

    const budget = /"max_budget_usd"\s*:\s*(\d+(?:\.\d+)?)/.exec(rawOutput);
    return budget ? { budgetUsd: Number(budget[1]) } : {};
  }

  extractUsage(rawStdout: string): RunnerUsage | undefined {
    const trimmed = resultLine(rawStdout);
    if (!trimmed) return undefined;

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return undefined;
    }

    if (!parsed || typeof parsed !== "object") return undefined;
    const envelope = parsed as Record<string, unknown>;
    if (envelope.type !== "result") return undefined;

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
    const trimmed = resultLine(rawStdout);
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

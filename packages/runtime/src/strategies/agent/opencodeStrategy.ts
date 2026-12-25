import { z } from "zod";
import type { AgentActivity, IAgentStrategy } from "./agentStrategy";
import type { AgentConfig } from "../../engine/agents/agentConfig";
import type { RunnerUsage } from "../../usage/usage";

/**
 * Returns the last complete JSON object found in the text. OpenCode streams
 * prose to stdout before the final answer, so a structured reply can be
 * surrounded by progress messages or markdown fences.
 */
function extractLastJsonObject(raw: string): string | undefined {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  let last: string | undefined;

  for (let i = 0; i < raw.length; i++) {
    const char = raw[i]!;

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === "{") {
      if (depth === 0) start = i;
      depth++;
      continue;
    }

    if (char === "}" && depth > 0) {
      depth--;

      if (depth === 0 && start !== -1) {
        const candidate = raw.slice(start, i + 1);
        try {
          JSON.parse(candidate);
          last = candidate;
        } catch {
          // Not valid JSON: keep scanning for the next object.
        }
        start = -1;
      }
    }
  }

  return last;
}

/** One event from `opencode run --format json` (NDJSON). */
interface OpenCodeEvent {
  type?: string;
  part?: {
    text?: string;
    cost?: number;
    tokens?: {
      input?: number;
      output?: number;
      reasoning?: number;
      cache?: { read?: number; write?: number };
    };
  };
}

function parseEvents(rawStdout: string): OpenCodeEvent[] {
  const events: OpenCodeEvent[] = [];
  for (const line of rawStdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        events.push(parsed as OpenCodeEvent);
      }
    } catch {
      // Not a JSON event: ignore the line.
    }
  }
  return events;
}

export class OpenCodeStrategy implements IAgentStrategy {
  getBinaryName(): string {
    return "opencode";
  }

  buildArgs(
    agent: AgentConfig,
    inputPrompt: string,
    schema?: z.ZodTypeAny,
  ): string[] {
    const promptParts: string[] = [];

    if (agent.systemPrompt) {
      promptParts.push(`System instructions:\n${agent.systemPrompt}`);
    }

    promptParts.push(inputPrompt);

    if (schema) {
      const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
      promptParts.push(
        [
          "IMPORTANT: Respond ONLY with a valid raw JSON object matching this schema.",
          "Do not include markdown code fences (```json), explanations, or extra text.",
          `JSON Schema: ${JSON.stringify(jsonSchema)}`,
        ].join("\n"),
      );
    }
    const args = ["run", "--standalone", "--format", "json"];
    if (agent.model) {
      args.push("--model", agent.model);
    }
    args.push(promptParts.join("\n\n"));
    return args;
  }

  /** Only what it writes: OpenCode's tool events have not been checked against a run. */
  activity(line: string): AgentActivity[] {
    let event: OpenCodeEvent | null;
    try {
      event = JSON.parse(line) as OpenCodeEvent | null;
    } catch {
      return [];
    }
    const text = event?.type === "text" ? event.part?.text : undefined;
    return text ? [{ kind: "text", text: text.length > 500 ? `${text.slice(0, 500)}…` : text }] : [];
  }

  extractOutput(rawStdout: string): string {
    const events = parseEvents(rawStdout);
    const text = events
      .filter((event) => event.type === "text" && event.part?.text)
      .map((event) => event.part!.text!)
      .join("\n");

    if (text.length > 0) {
      return text.trim();
    }

    // Older opencode versions ignore `--format json` and print prose, so keep
    // the last-JSON-object fallback for them.
    return extractLastJsonObject(rawStdout) ?? rawStdout.trim();
  }

  /**
   * Sums `step_finish` usage from `opencode run --format json`.
   *
   * @remarks
   * `input` excludes cache reads; `cache.write` is billed as input but is kept
   * in its own bucket. Reasoning stays separate when reported.
   */
  extractUsage(rawStdout: string): RunnerUsage | undefined {
    const steps = parseEvents(rawStdout).filter(
      (event) => event.type === "step_finish" && event.part?.tokens,
    );
    if (steps.length === 0) return undefined;

    const number = (value: unknown): number =>
      typeof value === "number" && Number.isFinite(value) ? value : 0;

    let costUsd: number | null = null;
    const usage: RunnerUsage = {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      costUsd: null,
      source: "reported",
    };

    for (const event of steps) {
      const tokens = event.part!.tokens!;
      usage.inputTokens += number(tokens.input);
      usage.outputTokens += number(tokens.output);
      usage.reasoningTokens += number(tokens.reasoning);
      usage.cacheReadTokens += number(tokens.cache?.read);
      usage.cacheWriteTokens += number(tokens.cache?.write);

      const cost = event.part!.cost;
      if (typeof cost === "number" && Number.isFinite(cost)) {
        costUsd = (costUsd ?? 0) + cost;
      }
    }

    usage.costUsd = costUsd;
    return usage;
  }

  /**
   * Running inside another OpenCode session leaks its session id and client
   * markers into this process. OpenCode then resolves the parent project and
   * writes there instead of the isolated worktree.
   */
  buildEnv(): Record<string, string | undefined> {
    return {
      OPENCODE: undefined,
      OPENCODE_SESSION_ID: undefined,
      OPENCODE_TERMINAL: undefined,
    };
  }
}

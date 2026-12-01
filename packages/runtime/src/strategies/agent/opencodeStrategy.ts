import { z } from "zod";
import type { IAgentStrategy } from "./agentStrategy";
import type { AgentConfig } from "../../engine/agents/agentConfig";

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
    const args = ["run", "--standalone"];
    if (agent.model) {
      args.push("--model", agent.model);
    }
    args.push(promptParts.join("\n\n"));
    return args;
  }

  extractOutput(rawStdout: string): string {
    return extractLastJsonObject(rawStdout) ?? rawStdout.trim();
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

import { z } from "zod";
import type { IAgentStrategy } from "./agentStrategy";
import type { AgentConfig } from "../../engine/agents/agentConfig";
import { mockValueFromSchema } from "../../engine/agents/mockValue";

export class MockStrategy implements IAgentStrategy {
  getBinaryName(): string {
    return "bun";
  }

  buildArgs(
    _agent: AgentConfig,
    inputPrompt: string,
    schema?: z.ZodTypeAny,
  ): string[] {
    const payload = schema
      ? JSON.stringify(mockValueFromSchema(schema))
      : `Mock output for: ${inputPrompt}`;

    return ["-e", `console.log(${JSON.stringify(payload)})`];
  }
}
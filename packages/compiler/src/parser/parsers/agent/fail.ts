import { syntaxError } from "@sam-lang/diagnostics";
import type { Token } from "../../../lexer/tokens";

/** Every complaint about an agent names it and its line. */
export function failAgent(agent: Token, why: string): never {
  syntaxError(`ValidationError in agent '${agent.value}' (line ${agent.line}): ${why}`);
}

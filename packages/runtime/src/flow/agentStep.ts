import type { z } from "zod";
import type { AgentError } from "../errors";
import type { Result } from "../result";
import type { Runtime } from "../types";
import { step, type Step, type StepContext } from "./step";

/**
 * A step that invokes an agent through a runtime.
 *
 * @remarks
 * The runtime is a port, not a global: pass the one built for this host. The
 * `prompt` selector reads the previous step's value, so the chain stays
 * declarative and readable.
 *
 * @param runtime - Runtime that owns the agent table.
 * @param agentName - Agent declared in `.sb`.
 * @param schema - Expected output schema.
 * @param prompt - Builds the prompt from the previous value.
 *
 * @example
 * ```ts
 * const classify = agentStep(
 *   runtime,
 *   "Classifier",
 *   TicketScore,
 *   ({ ticket }) => `Score: ${ticket}`,
 * );
 * ```
 */
export function agentStep<T>(
  runtime: Pick<Runtime, "use">,
  agentName: string,
  schema: z.ZodType<T>,
  prompt: (previous: unknown, ctx: StepContext) => string,
): Step<T> {
  return step<T>(agentName, async (ctx, previous) => {
    const input = prompt(previous, ctx);
    return runtime.use(agentName, input, schema, { signal: ctx.signal });
  });
}

/**
 * A step that invokes an agent and returns its raw string output.
 *
 * @see {@link agentStep} for the schema-validated variant.
 */
export function unsafeAgentStep(
  runtime: Pick<Runtime, "useUnsafe">,
  agentName: string,
  prompt: (previous: unknown, ctx: StepContext) => string,
): Step<string> {
  return step<string>(agentName, async (ctx, previous) => {
    return runtime.useUnsafe(agentName, prompt(previous, ctx), {
      signal: ctx.signal,
    });
  });
}

/** Re-exported so callers can type a failed step without importing internals. */
export type { AgentError, Result };

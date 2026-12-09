import type { z } from "zod";
import { err, type Result } from "../result";
import {
  Branch,
  type Flow,
  type FlowError,
  type FlowInput,
  Loop,
  Sequence,
  type Step,
  type StepContext,
} from "./step";

/**
 * Builds a flow as an immutable chain of steps.
 *
 * @remarks
 * Every method returns a new builder, so the chain itself is the program:
 *
 * ```ts
 * const flow = createFlow("main")
 *   .input("ticket", z.string())
 *   .step(agentStep(runtime, "Classifier", TicketScore, ({ ticket }) => ticket))
 *   .branch((value) => Boolean((value as Result<unknown>).ok), okStep, failStep)
 *   .build();
 * ```
 *
 * The builder never runs anything. `build()` validates the shape and freezes
 * the step list; `Flow.run()` executes it.
 */
export class FlowBuilder {
  private readonly flowName: string;
  private readonly inputs: FlowInput;
  private readonly steps: ReadonlyArray<Step>;

  private constructor(
    name: string,
    inputs: FlowInput,
    steps: ReadonlyArray<Step>,
  ) {
    this.flowName = name;
    this.inputs = inputs;
    this.steps = steps;
  }

  /**
   * Starts a new flow.
   *
   * @param name - Flow name, used in errors and reports.
   */
  static create(name: string): FlowBuilder {
    return new FlowBuilder(name, {}, []);
  }

  /**
   * Declares an input and its schema.
   *
   * @param name - Argument name.
   * @param schema - Zod schema used to validate the value.
   */
  input(name: string, schema: z.ZodType): FlowBuilder {
    return new FlowBuilder(this.flowName, {
      ...this.inputs,
      [name]: schema,
    }, this.steps);
  }

  /** Appends a step to the chain. */
  step(next: Step): FlowBuilder {
    return new FlowBuilder(this.flowName, this.inputs, [...this.steps, next]);
  }

  /**
   * Appends a conditional step.
   *
   * @param condition - Receives the previous value and the context.
   * @param whenTrue - Step to run when the condition is true.
   * @param whenFalse - Optional step for the false branch.
   */
  branch(
    condition: (previous: unknown, ctx: StepContext) => boolean,
    whenTrue: Step,
    whenFalse?: Step,
  ): FlowBuilder {
    return this.step(
      new Branch(
        `${this.flowName}.branch.${this.steps.length + 1}`,
        condition,
        whenTrue,
        whenFalse,
      ),
    );
  }

  /**
   * Appends a bounded loop.
   *
   * @param name - Loop name for reports.
   * @param maxIterations - Hard cap, must be a positive integer.
   * @param condition - Receives the iteration index; returning false stops.
   * @param body - Step run on each iteration.
   */
  loop(
    name: string,
    maxIterations: number,
    condition: (iteration: number, ctx: StepContext) => boolean,
    body: Step,
  ): FlowBuilder {
    return this.step(new Loop(name, maxIterations, condition, body));
  }

  /**
   * Freezes the builder into a runnable {@link Flow}.
   *
   * @throws `Error` when the flow has no name or no steps.
   */
  build(): Flow {
    if (this.flowName.trim() === "") {
      throw new Error("Flow name must not be empty.");
    }
    if (this.steps.length === 0) {
      throw new Error(`Flow '${this.flowName}' has no steps.`);
    }

    const name = this.flowName;
    const input = Object.freeze({ ...this.inputs });
    const steps = Object.freeze([...this.steps]);

    return Object.freeze({
      name,
      input,
      steps,
      async run(
        values: Record<string, unknown>,
        ctx?: Partial<StepContext>,
      ): Promise<Result<unknown[], FlowError>> {
        const validated: Record<string, unknown> = {};
        for (const [key, schema] of Object.entries(input)) {
          const parsed = await schema.safeParseAsync(values[key]);
          if (!parsed.success) {
            return err({
              code: "FLOW_INPUT_INVALID",
              flowName: name,
              input: key,
              message: `Flow '${name}' received an invalid '${key}' input.`,
            });
          }
          validated[key] = parsed.data;
        }

        return new Sequence(name, steps).execute({
          workspace: ctx?.workspace ?? "",
          signal: ctx?.signal,
        }, validated);
      },
    });
  }
}

/**
 * Starts a new flow builder.
 *
 * @param name - Flow name.
 *
 * @example
 * ```ts
 * const flow = createFlow("review").step(classify).build();
 * ```
 */
export function createFlow(name: string): FlowBuilder {
  return FlowBuilder.create(name);
}


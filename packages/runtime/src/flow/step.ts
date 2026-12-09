import type { z } from "zod";
import type { AgentError } from "../errors";
import type { Result } from "../result";

/**
 * Everything a step is allowed to know about the run.
 *
 * @remarks
 * The context is plain data so a step never reaches for a global. The host
 * decides the workspace, the abort signal and, later, the usage collector.
 */
export interface StepContext {
  /** Absolute workspace the step may touch. */
  readonly workspace: string;
  /** Cancels the step and anything it starts. */
  readonly signal?: AbortSignal;
}

/**
 * One unit of work inside a flow.
 *
 * @remarks
 * This is the leaf side of the Composite pattern: {@link Sequence},
 * {@link Branch} and {@link Loop} are steps too, so they compose without
 * special cases. A step returns a {@link Result}, never throws for expected
 * failures.
 */
export interface Step<T = unknown> {
  /** Stable name, used in errors and reports. */
  readonly name: string;
  /** Runs the step with the value produced by the previous step. */
  execute(ctx: StepContext, previous?: unknown): Promise<Result<T, AgentError>>;
}

/**
 * A step made from a function, without creating a class.
 *
 * @param name - Stable name for reports.
 * @param fn - Work to run.
 */
export function step<T>(
  name: string,
  fn: (ctx: StepContext, previous?: unknown) => Promise<Result<T, AgentError>>,
): Step<T> {
  return { name, execute: fn };
}

/**
 * Runs several steps in order and returns every value.
 *
 * @remarks
 * Execution stops at the first failed step. The failure is returned as-is, so
 * the caller keeps the original agent context.
 */
export class Sequence implements Step<unknown[]> {
  readonly name: string;
  private readonly steps: ReadonlyArray<Step>;

  constructor(name: string, steps: ReadonlyArray<Step>) {
    this.name = name;
    this.steps = [...steps];
  }

  async execute(ctx: StepContext, previous?: unknown) {
    const values: unknown[] = [];
    let last = previous;
    for (const current of this.steps) {
      const result = await current.execute(ctx, last);
      if (!result.ok) return result;
      values.push(result.value);
      last = result.value;
    }
    return { ok: true as const, value: values };
  }
}

/**
 * Runs one of two steps based on the value of the previous step.
 *
 * @remarks
 * This is what lets a flow read as a chain:
 * `step(classify).branch((value) => value.ok, publish, fail)`.
 */
export class Branch implements Step<unknown> {
  readonly name: string;
  private readonly condition: (
    previous: unknown,
    ctx: StepContext,
  ) => boolean;
  private readonly whenTrue: Step;
  private readonly whenFalse?: Step;

  constructor(
    name: string,
    condition: (previous: unknown, ctx: StepContext) => boolean,
    whenTrue: Step,
    whenFalse?: Step,
  ) {
    this.name = name;
    this.condition = condition;
    this.whenTrue = whenTrue;
    this.whenFalse = whenFalse;
  }

  execute(ctx: StepContext, previous?: unknown) {
    const chosen = this.condition(previous, ctx) ? this.whenTrue : this.whenFalse;
    if (!chosen) {
      return Promise.resolve({ ok: true as const, value: undefined });
    }
    return chosen.execute(ctx, previous);
  }
}

/**
 * Runs a body until a condition fails or the iteration cap is reached.
 *
 * @remarks
 * The cap is mandatory: a loop that can run forever is not allowed.
 */
export class Loop implements Step<unknown[]> {
  readonly name: string;
  private readonly maxIterations: number;
  private readonly condition: (iteration: number, ctx: StepContext) => boolean;
  private readonly body: Step;

  constructor(
    name: string,
    maxIterations: number,
    condition: (iteration: number, ctx: StepContext) => boolean,
    body: Step,
  ) {
    if (!Number.isInteger(maxIterations) || maxIterations < 1) {
      throw new Error("Loop maxIterations must be a positive integer.");
    }
    this.name = name;
    this.maxIterations = maxIterations;
    this.condition = condition;
    this.body = body;
  }

  async execute(ctx: StepContext) {
    const values: unknown[] = [];
    for (let iteration = 0; iteration < this.maxIterations; iteration++) {
      if (!this.condition(iteration, ctx)) break;
      const result = await this.body.execute(ctx, iteration);
      if (!result.ok) return result;
      values.push(result.value);
    }
    return { ok: true as const, value: values };
  }
}

/** Input schemas for a flow, keyed by argument name. */
export type FlowInput = Readonly<Record<string, z.ZodType>>;

/**
 * Errors a flow can produce: step errors plus its own input validation.
 *
 * @remarks
 * Kept separate from `AgentError` so agent code never has to handle an error
 * that did not come from an agent.
 */
export type FlowError =
  | AgentError
  | {
      code: "FLOW_INPUT_INVALID";
      flowName: string;
      input: string;
      message: string;
    };

/**
 * A built flow: validated input, an ordered chain of steps, and a `run`.
 *
 * @remarks
 * `Flow` is the frozen result of {@link FlowBuilder}. Build a new one to change
 * the flow; never mutate an existing flow.
 */
export interface Flow {
  readonly name: string;
  readonly input: FlowInput;
  readonly steps: ReadonlyArray<Step>;
  run(
    input: Record<string, unknown>,
    ctx?: Partial<StepContext>,
  ): Promise<Result<unknown[], FlowError>>;
}

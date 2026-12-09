/**
 * A single, synchronous stage of the compiler.
 *
 * @remarks
 * This is the leaf side of the Composite pattern: {@link PassSequence} is also
 * a `Pass`, so a stage and a group of stages can be used interchangeably.
 *
 * @example
 * ```ts
 * const lex: Pass<string, Token[]> = pass("lex", tokenize);
 * ```
 */
export interface Pass<TIn = unknown, TOut = unknown> {
  /** Stable name, used in errors and diagnostics. */
  readonly name: string;
  /** Runs the stage. Throws the stage's own typed error on failure. */
  run(input: TIn): TOut;
}

/**
 * A stage made from a function, without creating a class.
 *
 * @param name - Stable name for diagnostics.
 * @param fn - The transformation.
 */
export function pass<TIn, TOut>(
  name: string,
  fn: (input: TIn) => TOut,
): Pass<TIn, TOut> {
  return {
    name,
    run: fn,
  };
}

/**
 * Runs several passes in order, feeding each one's output to the next.
 *
 * @remarks
 * A `PassSequence` is itself a `Pass`, so sequences can be nested without any
 * special case. The sequence never inspects concrete passes, only the
 * {@link Pass} contract.
 *
 * @example
 * ```ts
 * const compiler = sequence("compiler", lex, parse, validate, emit);
 * const output = compiler.run(source);
 * ```
 */
export class PassSequence<TIn = unknown, TOut = unknown>
  implements Pass<TIn, TOut>
{
  /** Stable name for diagnostics. */
  readonly name: string;
  private readonly passes: ReadonlyArray<Pass>;

  /**
   * @param name - Name of the group.
   * @param passes - Stages to run in order. Empty is allowed and returns the input.
   */
  constructor(name: string, passes: ReadonlyArray<Pass>) {
    this.name = name;
    this.passes = [...passes];
  }

  /**
   * Runs every child pass in order.
   *
   * @param input - Input for the first pass.
   * @returns Output of the last pass.
   */
  run(input: TIn): TOut {
    let value: unknown = input;
    for (const stage of this.passes) {
      value = stage.run(value);
    }
    return value as TOut;
  }
}

/**
 * Builds a {@link PassSequence} from a list of passes.
 *
 * @param name - Name of the group.
 * @param passes - Stages to run in order.
 */
export function sequence<TIn, TOut>(
  name: string,
  ...passes: ReadonlyArray<Pass>
): PassSequence<TIn, TOut> {
  return new PassSequence<TIn, TOut>(name, passes);
}

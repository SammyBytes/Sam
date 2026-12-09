import { dirname } from "node:path";
import {
  coerceCliArgs,
  type FlowNode,
  type ProgramNode,
  Parser,
  resolveEntryFlow,
  tokenize,
} from "@sam-lang/compiler";

/** Everything needed to invoke the entry flow. */
export interface PreparedProgram {
  /** Parsed program. */
  ast: ProgramNode;
  /** Flow selected by `--flow` or by the entry rules. */
  entryFlow: FlowNode;
  /** Flow arguments already coerced to their declared types. */
  typedArgs: unknown[];
  /** Directory of the source file, used to resolve relative assets. */
  sourceDir: string;
}

/**
 * Parses the source, resolves the entry flow and coerces its arguments.
 *
 * @param source - `.sb` source text.
 * @param sourcePath - Absolute path of the source file.
 * @param flowName - Explicit `--flow`, if any.
 * @param flowArgs - Positional flow arguments.
 * @param stdinText - Piped input, used for a single string parameter.
 */
export function prepareProgram(
  source: string,
  sourcePath: string,
  flowName: string | undefined,
  flowArgs: string[],
  stdinText: string | undefined,
): PreparedProgram {
  const ast = new Parser(tokenize(source)).parse();
  const entryFlow = resolveEntryFlow(ast, flowName);
  const typedArgs = coerceCliArgs(entryFlow, flowArgs, stdinText);

  return {
    ast,
    entryFlow,
    typedArgs,
    sourceDir: dirname(sourcePath),
  };
}

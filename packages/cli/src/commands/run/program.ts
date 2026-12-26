import { dirname } from "node:path";
import {
  coerceCliArgs,
  type FlowNode,
  type McpLockFile,
  type ProgramNode,
  Parser,
  resolveEntryFlow,
  tokenize,
} from "@sam-lang/compiler";
import { loadMcpLock } from "../mcp/lockFile";

/** Names that `--dry-run-check` and `--dry-run-agent` may reference. */
export interface DeclaredNames {
  checks: string[];
  agents: string[];
  apis: string[];
}

/**
 * Collects the check and agent names declared by a program.
 *
 * @param ast - Parsed program.
 * @returns Names in declaration order.
 */
export function declaredNames(ast: ProgramNode): DeclaredNames {
  const names: DeclaredNames = { checks: [], agents: [], apis: [] };
  for (const node of ast.body) {
    if (node.type === "CheckDeclaration") names.checks.push(node.name);
    if (node.type === "AgentDeclaration") names.agents.push(node.name);
    if (node.type === "ApiDeclaration") names.apis.push(node.name);
  }
  return names;
}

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
  /** The reviewed tool types of its `mcp` servers, if synced. */
  mcpLock?: McpLockFile;
}

/** The caller supplied flow arguments that do not match the flow signature. */
export class InvalidFlowArgsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidFlowArgsError";
  }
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

  let typedArgs: unknown[];
  try {
    typedArgs = coerceCliArgs(entryFlow, flowArgs, stdinText);
  } catch (error) {
    throw new InvalidFlowArgsError(
      error instanceof Error ? error.message : String(error),
    );
  }

  return {
    ast,
    entryFlow,
    typedArgs,
    sourceDir: dirname(sourcePath),
    mcpLock: loadMcpLock(sourcePath),
  };
}

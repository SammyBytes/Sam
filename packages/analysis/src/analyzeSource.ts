import {
  Parser,
  analyze,
  applySuppressions,
  checkMcpCalls,
  parseSuppressions,
  tokenize,
  usesMcpTools,
  type McpLockFile,
  type ProgramNode,
} from "@sam-lang/compiler";
import {
  isDiagnosticError,
  sortDiagnostics,
  type Diagnostic,
} from "@sam-lang/diagnostics";
import {
  applyConfig,
  findConfigPath,
  loadConfig,
  type CheckConfig,
} from "./config";

/** Inputs for {@link analyzeSource}. */
export interface AnalyzeSourceOptions {
  /**
   * Absolute directory of the source file, used to find the nearest `sam.toml`.
   *
   * @remarks
   * When omitted no config is searched and default rules apply. An explicit
   * `configPath` is still honored.
   */
  startDir?: string;
  /**
   * Absolute path of an explicit config file.
   *
   * @remarks
   * When present it replaces the ancestor search and must exist. Passing a
   * relative path is the caller's responsibility to resolve; analysis never
   * reads the current working directory.
   */
  configPath?: string;
  /**
   * The program's MCP lock file, to check its tool calls against.
   *
   * @remarks
   * Omit it and tool calls are not checked; pass `{ lock: undefined }` when the program has none yet.
   */
  mcp?: { lock: McpLockFile | undefined };
}

/**
 * Analyzes one `.sb` source without executing it.
 *
 * @remarks
 * This is the shared entry point for `sam check` and editor hosts. It finds
 * and loads the project config, parses and validates the source, runs the
 * offline analyzer, applies configured severities and removes inline
 * suppressions. A syntax or semantic error becomes a single diagnostic and
 * skips the analyzer, matching `sam check`.
 *
 * The returned diagnostics are ordered deterministically. `--strict` is a
 * host presentation choice and is not applied here.
 *
 * @param source - Full `.sb` source.
 * @param options - Source directory and optional explicit config path.
 * @returns Effective diagnostics for the source.
 * @throws {@link CheckConfigError} when the config is missing or invalid.
 */
export async function analyzeSource(
  source: string,
  options: AnalyzeSourceOptions,
): Promise<Diagnostic[]> {
  const explicitConfig = options.configPath !== undefined;
  const configPath = explicitConfig
    ? options.configPath
    : options.startDir === undefined
      ? undefined
      : await findConfigPath(options.startDir);
  const config = await loadConfig(configPath, explicitConfig);

  return analyzeWithConfig(source, config, options.mcp);
}

/** A program nobody synced is unfinished, not wrong: compiling it is what fails. */
function checkTools(program: ProgramNode, lock: McpLockFile | undefined): Diagnostic[] {
  if (!usesMcpTools(program)) return [];
  if (!lock) {
    return [{ code: "mcp/not-synced", severity: "warning", message: "Tool calls are not checked: there is no lock file yet. Run 'sam mcp sync' and commit it." }];
  }
  checkMcpCalls(program, lock);
  return [];
}

/** Runs parsing, analysis, configuration and suppressions. */
function analyzeWithConfig(source: string, config: CheckConfig, mcp: AnalyzeSourceOptions["mcp"]): Diagnostic[] {
  let diagnostics: Diagnostic[];
  try {
    const program = new Parser(tokenize(source)).parse();
    diagnostics = analyze(program);
    if (mcp) diagnostics.push(...checkTools(program, mcp.lock));
  } catch (error) {
    if (isDiagnosticError(error)) {
      diagnostics = [error.diagnostic];
    } else {
      throw error;
    }
  }

  const configured = applyConfig(diagnostics, config.rules);
  const filtered = applySuppressions(configured, parseSuppressions(source));
  return sortDiagnostics(filtered);
}

import { defineCommand } from "citty";
import { dirname, resolve } from "node:path";
import {
  Parser,
  analyze,
  applySuppressions,
  parseSuppressions,
  tokenize,
} from "@sam-lang/compiler";
import {
  createDiagnosticReport,
  formatDiagnostic,
  isDiagnosticError,
  type Diagnostic,
} from "@sam-lang/diagnostics";
import { ExitCode } from "../../exitCodes";
import { MissingSourceFileError, readSource } from "../run/input";
import {
  CheckConfigError,
  applyConfig,
  findConfigPath,
  loadConfig,
} from "./config";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Promotes analyzer warnings to errors, as `--strict` requires. */
export function applyStrict(diagnostics: readonly Diagnostic[]): Diagnostic[] {
  return diagnostics.map((diagnostic) =>
    diagnostic.severity === "warning"
      ? { ...diagnostic, severity: "error" }
      : diagnostic,
  );
}

async function checkFile(
  file: string,
  strict: boolean,
  configPath: string | undefined,
): Promise<Diagnostic[]> {
  const sourcePath = resolve(file);
  const source = await readSource(sourcePath, file);
  const configPathToUse =
    configPath !== undefined
      ? resolve(configPath)
      : await findConfigPath(dirname(sourcePath));
  const config = await loadConfig(configPathToUse, configPath !== undefined);

  let diagnostics: Diagnostic[];
  try {
    const program = new Parser(tokenize(source)).parse();
    diagnostics = analyze(program);
  } catch (error) {
    if (isDiagnosticError(error)) {
      diagnostics = [error.diagnostic];
    } else {
      throw error;
    }
  }

  const configured = applyConfig(diagnostics, config.rules);
  const filtered = applySuppressions(configured, parseSuppressions(source));

  return strict ? applyStrict(filtered) : filtered;
}

export default defineCommand({
  meta: {
    name: "check",
    description: "Analyze a .sb file without running it",
  },
  args: {
    file: {
      type: "positional",
      description: "Path to the .sb source file",
      required: true,
    },
    config: {
      type: "string",
      description:
        "Path to sam.toml (defaults to the nearest one above the file)",
    },
    json: {
      type: "boolean",
      description: "Print the versioned diagnostic report as JSON",
    },
    strict: {
      type: "boolean",
      description: "Treat warnings as errors",
    },
  },
  async run({ args }) {
    let diagnostics: Diagnostic[];
    try {
      diagnostics = await checkFile(
        args.file,
        args.strict ?? false,
        args.config,
      );
    } catch (error) {
      if (error instanceof MissingSourceFileError) {
        console.error(error.message);
        process.exit(ExitCode.Usage);
      }
      if (error instanceof CheckConfigError) {
        console.error(error.message);
        process.exit(ExitCode.Usage);
      }
      console.error(errorMessage(error));
      process.exit(ExitCode.Internal);
    }

    if (args.json) {
      const report = createDiagnosticReport([
        { file: args.file, diagnostics },
      ]);
      console.log(JSON.stringify(report, null, 2));
      if (report.summary.error > 0) process.exit(ExitCode.Compile);
      return;
    }

    for (const diagnostic of diagnostics) {
      console.error(formatDiagnostic(diagnostic, { file: args.file }));
    }

    const errors = diagnostics.filter(
      (diagnostic) => diagnostic.severity === "error",
    ).length;
    if (errors > 0) process.exit(ExitCode.Compile);
  },
});

import { defineCommand } from "citty";
import { dirname, resolve } from "node:path";
import { CheckConfigError, analyzeSource } from "@sam-lang/analysis";
import { UiSyntaxError, isUiFile, parseUi } from "@sam-lang/compiler";
import {
  createDiagnosticReport,
  formatDiagnostic,
  type Diagnostic,
} from "@sam-lang/diagnostics";
import { ExitCode } from "../../exitCodes";
import { MissingSourceFileError, readSource } from "../run/input";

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

/** A `.ui.sb` is a drawing, not a program: only its own format is checked. */
function checkDrawing(source: string): Diagnostic[] {
  try {
    parseUi(source);
    return [];
  } catch (error) {
    if (!(error instanceof UiSyntaxError)) throw error;
    const at = { line: error.line, column: error.column };
    return [{ code: "syntax/drawing", severity: "error", message: error.message.replace(/^Line \d+: /, ""), span: { start: at, end: at } }];
  }
}

async function checkFile(
  file: string,
  strict: boolean,
  configPath: string | undefined,
): Promise<Diagnostic[]> {
  const sourcePath = resolve(file);
  const source = await readSource(sourcePath, file);
  const diagnostics = isUiFile(file) ? checkDrawing(source) : await analyzeSource(source, {
    startDir: dirname(sourcePath),
    ...(configPath === undefined ? {} : { configPath: resolve(configPath) }),
  });

  return strict ? applyStrict(diagnostics) : diagnostics;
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

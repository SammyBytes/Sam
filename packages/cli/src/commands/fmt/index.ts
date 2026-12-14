import { defineCommand } from "citty";
import { relative } from "node:path";
import { formatSource } from "@sam-lang/formatter";
import {
  formatDiagnostic,
  isDiagnosticError,
} from "@sam-lang/diagnostics";
import { ExitCode } from "../../exitCodes";
import { MissingSourceFileError, readSource } from "../run/input";
import { resolveFormatTargets } from "./targets";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Maps a formatter failure to the CLI contract.
 *
 * @remarks
 * A `DiagnosticError` means the source is invalid, so it is a compile
 * failure. Any other error is a formatter bug and must not be reported as a
 * user source error.
 *
 * @param error - Value thrown by `formatSource`.
 * @returns The compile or internal exit code.
 */
export function exitCodeForFormatError(error: unknown): number {
  return isDiagnosticError(error) ? ExitCode.Compile : ExitCode.Internal;
}

function failUsage(message: string): never {
  console.error(message);
  process.exit(ExitCode.Usage);
}

/** Formats one source or exits with the matching code. */
function formatOrExit(source: string, displayPath: string): string {
  try {
    return formatSource(source);
  } catch (error) {
    if (isDiagnosticError(error)) {
      console.error(formatDiagnostic(error.diagnostic, { file: displayPath }));
    } else {
      console.error(`Internal formatter error: ${errorMessage(error)}`);
    }
    process.exit(exitCodeForFormatError(error));
  }
}

/** Path shown to the user: relative to cwd when possible. */
function displayPathFor(absolute: string): string {
  return relative(process.cwd(), absolute) || absolute;
}

export default defineCommand({
  meta: {
    name: "fmt",
    description: "Format .sb sources in place, or stdin to stdout",
  },
  args: {
    file: {
      type: "positional",
      description: "Path to a .sb file or a directory to walk",
      required: false,
    },
    check: {
      type: "boolean",
      description: "Exit 1 when a source is not formatted, without writing",
    },
    stdin: {
      type: "boolean",
      description: "Read source from stdin and write the result to stdout",
    },
  },
  async run({ args }) {
    if (args.stdin) {
      if (args.file !== undefined) {
        failUsage("sam fmt --stdin does not accept a path.");
      }
      await formatStdin(args.check === true);
      return;
    }

    if (args.file === undefined) {
      failUsage("Missing path. Use `sam fmt <file|dir>` or `sam fmt --stdin`.");
    }

    const targets = await resolveTargets(args.file);
    let unformatted = false;

    for (const target of targets) {
      const displayPath = displayPathFor(target);
      const source = await readTarget(target, displayPath);
      const formatted = formatOrExit(source, displayPath);

      if (args.check) {
        if (formatted !== source) {
          console.error(`Unformatted: ${displayPath}`);
          unformatted = true;
        }
        continue;
      }

      if (formatted !== source) {
        await Bun.write(target, formatted);
      }
    }

    if (unformatted) process.exit(1);
  },
});

async function resolveTargets(pathArg: string): Promise<string[]> {
  try {
    return await resolveFormatTargets(pathArg);
  } catch (error) {
    if (error instanceof MissingSourceFileError) {
      failUsage(error.message);
    }
    console.error(errorMessage(error));
    process.exit(ExitCode.Internal);
  }
}

async function readTarget(
  sourcePath: string,
  displayPath: string,
): Promise<string> {
  try {
    return await readSource(sourcePath, displayPath);
  } catch (error) {
    if (error instanceof MissingSourceFileError) {
      failUsage(error.message);
    }
    console.error(errorMessage(error));
    process.exit(ExitCode.Internal);
  }
}

async function formatStdin(check: boolean): Promise<void> {
  const source = await Bun.stdin.text();
  const formatted = formatOrExit(source, "<stdin>");

  if (check) {
    if (formatted !== source) {
      console.error("Unformatted: <stdin>");
      process.exit(1);
    }
    return;
  }

  process.stdout.write(formatted);
}

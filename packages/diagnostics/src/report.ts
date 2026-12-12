import type {
  Diagnostic,
  DiagnosticFile,
  DiagnosticReport,
  DiagnosticSummary,
} from "./types";
import { sortDiagnostics } from "./format";

/** Returns a summary with every count set to zero. */
export function emptySummary(): DiagnosticSummary {
  return { error: 0, warning: 0, info: 0, hint: 0 };
}

/**
 * Counts diagnostics by severity.
 *
 * @param diagnostics - Diagnostics to count.
 * @returns A fresh summary.
 */
export function summarizeDiagnostics(
  diagnostics: readonly Diagnostic[],
): DiagnosticSummary {
  const summary = emptySummary();

  for (const diagnostic of diagnostics) {
    summary[diagnostic.severity] += 1;
  }

  return summary;
}

/**
 * Builds the versioned envelope used by `sam check --json`.
 *
 * @remarks
 * Each file's diagnostics are sorted deterministically. The summary is computed
 * from the sorted diagnostics.
 *
 * @param files - Diagnostics grouped by file.
 * @returns A new report with `version: 1`.
 */
export function createDiagnosticReport(
  files: readonly DiagnosticFile[],
): DiagnosticReport {
  const sortedFiles = files.map((file) => ({
    file: file.file,
    diagnostics: sortDiagnostics(file.diagnostics),
  }));

  return {
    version: 1,
    files: sortedFiles,
    summary: summarizeDiagnostics(
      sortedFiles.flatMap((file) => file.diagnostics),
    ),
  };
}

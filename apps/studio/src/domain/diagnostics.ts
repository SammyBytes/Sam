// What `sam check --json` reports about a source file.

export type Severity = "error" | "warning" | "info" | "hint";
export type Diagnostic = { code: string; severity: Severity; message: string; line: number; column: number };

const SEVERITIES: readonly string[] = ["error", "warning", "info", "hint"];

/** Most serious first, so the panel opens on what needs fixing. */
export const severityRank = (severity: Severity): number => SEVERITIES.indexOf(severity);

type Raw = { code?: unknown; severity?: unknown; message?: unknown; span?: { start?: { line?: unknown; column?: unknown } } };

/** Reads the `DiagnosticReport` envelope (`version: 1`) into a flat, sorted list. */
export function parseDiagnostics(json: unknown): Diagnostic[] {
  const files = (json as { files?: { diagnostics?: Raw[] }[] } | null)?.files;
  if (!Array.isArray(files)) throw new Error("Unexpected report from sam check");
  return files
    .flatMap((file) => file.diagnostics ?? [])
    .map((d) => ({
      code: String(d.code ?? ""),
      severity: (SEVERITIES.includes(String(d.severity)) ? d.severity : "error") as Severity,
      message: String(d.message ?? ""),
      line: Number(d.span?.start?.line ?? 1),
      column: Number(d.span?.start?.column ?? 1),
    }))
    .sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || a.line - b.line || a.column - b.column);
}

import { matchesDiagnosticCode } from "@sam-lang/compiler";
import type { Diagnostic, DiagnosticSeverity } from "@sam-lang/diagnostics";

/** Severities accepted in `sam.config.json`. `off` drops the diagnostic. */
export type ConfiguredSeverity = "off" | DiagnosticSeverity;

/** The project configuration read by `sam check`. */
export interface CheckConfig {
  rules: Record<string, ConfiguredSeverity>;
}

/** Raised when `sam.config.json` is missing, malformed or invalid. */
export class CheckConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckConfigError";
  }
}

const SEVERITIES = new Set<ConfiguredSeverity>([
  "off",
  "error",
  "warning",
  "info",
  "hint",
]);

/**
 * Loads `sam.config.json`.
 *
 * @param path - Absolute path to the configuration file.
 * @param required - When `true`, a missing file is an error.
 * @returns Parsed configuration. A missing optional file returns `{ rules: {} }`.
 * @throws {@link CheckConfigError} when the file is missing or invalid.
 */
export async function loadConfig(
  path: string,
  required: boolean,
): Promise<CheckConfig> {
  const file = Bun.file(path);

  if (!(await file.exists())) {
    if (required) {
      throw new CheckConfigError(`Config file not found: ${path}`);
    }
    return { rules: {} };
  }

  let raw: unknown;
  try {
    raw = await file.json();
  } catch (error) {
    throw new CheckConfigError(
      `Invalid JSON in ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return parseConfig(raw, path);
}

/** Validates the configuration shape. */
function parseConfig(raw: unknown, path: string): CheckConfig {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new CheckConfigError(`Invalid config in ${path}: expected an object`);
  }

  const rules = (raw as { rules?: unknown }).rules;
  if (rules === undefined) return { rules: {} };
  if (rules === null || typeof rules !== "object" || Array.isArray(rules)) {
    throw new CheckConfigError(
      `Invalid config in ${path}: 'rules' must be an object`,
    );
  }

  const parsed: Record<string, ConfiguredSeverity> = {};
  for (const [code, severity] of Object.entries(rules)) {
    if (typeof severity !== "string" || !SEVERITIES.has(severity as ConfiguredSeverity)) {
      throw new CheckConfigError(
        `Invalid config in ${path}: rule '${code}' must be one of off, error, warning, info, hint`,
      );
    }
    parsed[code] = severity as ConfiguredSeverity;
  }

  return { rules: parsed };
}

/**
 * Applies configured severities to diagnostics.
 *
 * @remarks
 * Exact codes win over `/*` prefixes, and longer prefixes win over shorter
 * ones, so configuration stays deterministic. `off` removes the diagnostic.
 *
 * @param diagnostics - Diagnostics after analysis.
 * @param rules - Rule map from `sam.config.json`.
 * @returns A new array with effective severities.
 */
export function applyConfig(
  diagnostics: readonly Diagnostic[],
  rules: Record<string, ConfiguredSeverity>,
): Diagnostic[] {
  const patterns = Object.keys(rules).sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  );

  return diagnostics.flatMap((diagnostic) => {
    const pattern = patterns.find((candidate) =>
      matchesDiagnosticCode(candidate, diagnostic.code),
    );
    const severity = pattern ? rules[pattern] : undefined;

    if (severity === "off") return [];
    if (severity === undefined) return [diagnostic];

    return [{ ...diagnostic, severity }];
  });
}

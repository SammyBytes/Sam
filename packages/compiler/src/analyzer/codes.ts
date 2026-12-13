/**
 * Returns whether a configured or suppression pattern matches a diagnostic code.
 *
 * @remarks
 * Patterns are exact (`lint/literal-secret`) or a namespace prefix ending in
 * `/*` (`lint/*`). The wildcard `*` matches everything.
 *
 * @param pattern - Exact code or prefix ending in `/*`.
 * @param code - Diagnostic code to test.
 */
export function matchesDiagnosticCode(pattern: string, code: string): boolean {
  const normalized = pattern.trim();

  if (normalized === "*" || normalized === code) return true;
  if (normalized.endsWith("/*")) {
    return code.startsWith(normalized.slice(0, -1));
  }

  return false;
}

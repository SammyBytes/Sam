/**
 * Settings shared by the extension and its tests.
 *
 * @remarks
 * Keeping the default and parsing rules here lets the manifest, the client
 * and the tests agree without loading the `vscode` module.
 */

/** Configuration section that owns every Sam setting. */
export const CONFIGURATION_SECTION = "sam";

/** Setting that selects the executable used for `sam lsp`. */
export const SERVER_PATH_SETTING = "serverPath";

/** Command used when the user has not configured an executable. */
export const DEFAULT_SERVER_PATH = "sam";

/** Arguments that turn the Sam executable into a language server. */
export const SERVER_ARGS = ["lsp"] as const;

/**
 * Normalizes the configured server path.
 *
 * @param configured - Raw value from the `sam.serverPath` setting.
 * @returns The trimmed path, or {@link DEFAULT_SERVER_PATH} when empty.
 */
export function resolveServerPath(configured: string | undefined): string {
  const value = configured?.trim() ?? "";
  return value.length > 0 ? value : DEFAULT_SERVER_PATH;
}

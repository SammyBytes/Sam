import { dirname, join, resolve } from "node:path";
import { matchesDiagnosticCode } from "@sam-lang/compiler";
import type { Diagnostic, DiagnosticSeverity } from "@sam-lang/diagnostics";

/** Severities accepted in `sam.toml`. `off` drops the diagnostic. */
export type ConfiguredSeverity = "off" | DiagnosticSeverity;

/** The project configuration read by `sam check`. */
export interface CheckConfig {
  rules: Record<string, ConfiguredSeverity>;
  /** Absolute path of the file that was read, when one was found. */
  path?: string;
}

/** The operator's tool and the folder its command is relative to. */
export interface DataProtector {
  target: string | string[];
  directory: string;
}

/** Name of the project configuration file. */
export const CONFIG_FILE = "sam.toml";

/** Raised when `sam.toml` is missing, malformed or invalid. */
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
 * Finds `sam.toml` starting at `startDir` and walking up to the root.
 *
 * @remarks
 * The search is deterministic: the nearest ancestor wins. It never reads the
 * current working directory or environment variables.
 *
 * @param startDir - Absolute directory of the checked file.
 * @returns Absolute path of the nearest `sam.toml`, or `undefined`.
 */
export async function findConfigPath(
  startDir: string,
): Promise<string | undefined> {
  let directory = resolve(startDir);

  for (;;) {
    const candidate = join(directory, CONFIG_FILE);
    if (await Bun.file(candidate).exists()) return candidate;

    const parent = dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

/**
 * Loads the `[check]` table of `sam.toml`.
 *
 * @param path - Absolute path to the configuration file, or `undefined` to skip
 *   loading.
 * @param required - When `true`, a missing file is an error.
 * @returns Parsed configuration. Without a file it returns `{ rules: {} }`.
 * @throws {@link CheckConfigError} when the file is missing or invalid.
 */
export async function loadConfig(
  path: string | undefined,
  required: boolean,
): Promise<CheckConfig> {
  if (path === undefined) {
    if (required) {
      throw new CheckConfigError(`Config file not found: ${CONFIG_FILE}`);
    }
    return { rules: {} };
  }

  const file = Bun.file(path);

  if (!(await file.exists())) {
    if (required) {
      throw new CheckConfigError(`Config file not found: ${path}`);
    }
    return { rules: {} };
  }

  return { ...parseConfig(await readToml(path), path), path };
}

export async function readToml(path: string): Promise<unknown> {
  try {
    return Bun.TOML.parse(await Bun.file(path).text());
  } catch (error) {
    throw new CheckConfigError(`Invalid TOML in ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Validates the `[check]` table. */
function parseConfig(raw: unknown, path: string): CheckConfig {
  if (!isTable(raw)) {
    throw new CheckConfigError(`Invalid config in ${path}: expected a table`);
  }

  const check = raw.check;
  if (check === undefined) return { rules: {} };
  if (!isTable(check)) {
    throw new CheckConfigError(
      `Invalid config in ${path}: 'check' must be a table`,
    );
  }

  const rules = check.rules;
  if (rules === undefined) return { rules: {} };
  if (!isTable(rules)) {
    throw new CheckConfigError(
      `Invalid config in ${path}: 'check.rules' must be a table`,
    );
  }

  const parsed: Record<string, ConfiguredSeverity> = {};
  for (const [code, severity] of Object.entries(rules)) {
    if (
      typeof severity !== "string" ||
      !SEVERITIES.has(severity as ConfiguredSeverity)
    ) {
      throw new CheckConfigError(
        `Invalid config in ${path}: rule '${code}' must be one of off, error, warning, info, hint`,
      );
    }
    parsed[code] = severity as ConfiguredSeverity;
  }

  return { rules: parsed };
}

/** Narrows a TOML value to a table. */
export function isTable(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Applies configured severities to diagnostics.
 *
 * @remarks
 * Exact codes win over `/*` prefixes, and longer prefixes win over shorter
 * ones, so configuration stays deterministic. `off` removes the diagnostic.
 *
 * @param diagnostics - Diagnostics after analysis.
 * @param rules - Rule map from the `[check.rules]` table.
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

/**
 * `[api] allowed_hosts` of the nearest `sam.toml`, which limits where `call`
 * may send whatever a program says. `[mcp] allowed_hosts` does the same for
 * remote `mcp` servers.
 *
 * @returns `undefined` when the project does not restrict hosts.
 * @throws {@link CheckConfigError} on a malformed list: a typo must not open every host.
 */
export async function loadAllowedHosts(startDir: string, table: "api" | "mcp" = "api"): Promise<string[] | undefined> {
  const path = await findConfigPath(startDir);
  if (path === undefined) return undefined;

  const raw = await readToml(path);
  const found = isTable(raw) ? raw[table] : undefined;
  if (found === undefined) return undefined;
  if (!isTable(found)) throw new CheckConfigError(`Invalid config in ${path}: '${table}' must be a table`);

  const unknown = Object.keys(found).find((key) => key !== "allowed_hosts");
  if (unknown) throw new CheckConfigError(`Invalid config in ${path}: unknown key '${table}.${unknown}'`);
  const hosts = found.allowed_hosts;
  if (hosts === undefined) return undefined;
  if (!Array.isArray(hosts) || !hosts.every((host) => typeof host === "string")) {
    throw new CheckConfigError(`Invalid config in ${path}: '${table}.allowed_hosts' must be a list of hosts`);
  }
  return hosts;
}

/**
 * `[data] protector` of the nearest `sam.toml`: a URL, a command, or a command
 * with its arguments. `on_error` can only be `"deny"`.
 *
 * @returns `undefined` when the project sets none. A command runs in `directory`, where `sam.toml` is.
 * @throws {@link CheckConfigError} on a malformed table: a typo must not send data unprotected.
 */
export async function loadDataProtector(startDir: string): Promise<DataProtector | undefined> {
  const path = await findConfigPath(startDir);
  if (path === undefined) return undefined;

  const raw = await readToml(path);
  const data = isTable(raw) ? raw.data : undefined;
  if (data === undefined) return undefined;
  const fail = (reason: string): never => {
    throw new CheckConfigError(`Invalid config in ${path}: ${reason}`);
  };
  if (!isTable(data)) return fail("'data' must be a table");

  const unknown = Object.keys(data).find((key) => key !== "protector" && key !== "on_error");
  if (unknown) fail(`unknown key 'data.${unknown}'`);
  if (data.on_error !== undefined && data.on_error !== "deny") fail("'data.on_error' can only be \"deny\"");

  const protector = data.protector;
  const directory = dirname(path);
  if (typeof protector === "string" && protector !== "") return { target: protector, directory };
  if (Array.isArray(protector) && protector.length > 0 && protector.every((part) => typeof part === "string")) {
    return { target: protector as string[], directory };
  }
  return fail("'data.protector' must be a URL, a command or a list with a command and its arguments");
}

/**
 * `[approval] required` of the nearest `sam.toml`: ask before every `api` call
 * that writes. A program cannot opt out.
 *
 * @throws {@link CheckConfigError} on a malformed table: a typo must not switch approval off.
 */
export async function loadApprovalRequired(startDir: string): Promise<boolean> {
  const path = await findConfigPath(startDir);
  if (path === undefined) return false;

  const raw = await readToml(path);
  const approval = isTable(raw) ? raw.approval : undefined;
  if (approval === undefined) return false;
  if (!isTable(approval) || Object.keys(approval).some((key) => key !== "required") || typeof approval.required !== "boolean") {
    throw new CheckConfigError(`Invalid config in ${path}: [approval] takes only 'required = true' or 'false'`);
  }
  return approval.required;
}

/** Where runs are recorded, and whether their content is kept. */
export interface AuditConfig {
  directory: string;
  content: boolean;
}

/**
 * `[audit]` of the nearest `sam.toml`. With the table present every `sam run`
 * is recorded, whatever the program says.
 *
 * @throws {@link CheckConfigError} on a malformed table: a typo must not switch the record off.
 */
export async function loadAuditConfig(startDir: string): Promise<AuditConfig | undefined> {
  const path = await findConfigPath(startDir);
  if (path === undefined) return undefined;

  const raw = await readToml(path);
  const audit = isTable(raw) ? raw.audit : undefined;
  if (audit === undefined) return undefined;
  const valid =
    isTable(audit) &&
    Object.keys(audit).every((key) => key === "dir" || key === "content") &&
    (audit.dir === undefined || (typeof audit.dir === "string" && audit.dir !== "")) &&
    (audit.content === undefined || typeof audit.content === "boolean");
  if (!valid) throw new CheckConfigError(`Invalid config in ${path}: [audit] takes 'dir' (text) and 'content' (true or false)`);

  const { dir = ".sam/audit", content = false } = audit as { dir?: string; content?: boolean };
  const root = dirname(path);
  const directory = resolve(root, dir);
  // the folder gets a `.gitignore` that hides everything in it
  if (directory === root || root.startsWith(join(directory, "/"))) {
    throw new CheckConfigError(`Invalid config in ${path}: [audit] 'dir' needs a folder of its own, not the project's`);
  }
  return { directory, content };
}

/**
 * `[metrics]` of the nearest `sam.toml`: where each run's numbers are kept.
 *
 * @returns The folder, or `undefined` when the project keeps none.
 * @throws {@link CheckConfigError} on a malformed table.
 */
export async function loadMetricsDirectory(startDir: string): Promise<string | undefined> {
  const path = await findConfigPath(startDir);
  if (path === undefined) return undefined;

  const raw = await readToml(path);
  const metrics = isTable(raw) ? raw.metrics : undefined;
  if (metrics === undefined) return undefined;
  const valid =
    isTable(metrics) &&
    Object.keys(metrics).every((key) => key === "dir") &&
    (metrics.dir === undefined || (typeof metrics.dir === "string" && metrics.dir !== ""));
  if (!valid) throw new CheckConfigError(`Invalid config in ${path}: [metrics] takes only 'dir' (text)`);

  const { dir = ".sam/metrics" } = metrics as { dir?: string };
  const root = dirname(path);
  const directory = resolve(root, dir);
  if (directory === root || root.startsWith(join(directory, "/"))) {
    throw new CheckConfigError(`Invalid config in ${path}: [metrics] 'dir' needs a folder of its own, not the project's`);
  }
  return directory;
}

/** `[store]` of `sam.toml`. */
export interface StoreConfig {
  encrypt?: "sensitive" | "all";
  keyEnv?: string;
  /** Absolute. */
  directory?: string;
  allowGrants?: boolean;
}

/**
 * `[store]` of the nearest `sam.toml`: how records must be protected and where
 * they go. A program cannot weaken it.
 *
 * @throws {@link CheckConfigError} on a malformed table: a typo must not leave records in clear.
 */
export async function loadStoreConfig(startDir: string): Promise<StoreConfig | undefined> {
  const path = await findConfigPath(startDir);
  if (path === undefined) return undefined;

  const raw = await readToml(path);
  const store = isTable(raw) ? raw.store : undefined;
  if (store === undefined) return undefined;
  const fail = (reason: string): never => {
    throw new CheckConfigError(`Invalid config in ${path}: ${reason}`);
  };
  if (!isTable(store)) return fail("'store' must be a table");

  const unknown = Object.keys(store).find((key) => !["encrypt", "key_env", "directory", "allow_grants"].includes(key));
  if (unknown) fail(`unknown key 'store.${unknown}'`);
  const { encrypt, key_env: keyEnv, directory, allow_grants: allowGrants } = store;
  if (allowGrants !== undefined && typeof allowGrants !== "boolean") fail("'store.allow_grants' must be true or false");
  if (encrypt !== undefined && encrypt !== "sensitive" && encrypt !== "all") fail(`'store.encrypt' must be "sensitive" or "all"`);
  if (keyEnv !== undefined && (typeof keyEnv !== "string" || !/^[A-Z_][A-Z0-9_]*$/i.test(keyEnv))) fail("'store.key_env' must name a variable");
  if (directory !== undefined && (typeof directory !== "string" || directory === "")) fail("'store.directory' must be a folder");

  return {
    ...(encrypt === undefined ? {} : { encrypt: encrypt as "sensitive" | "all" }),
    ...(keyEnv === undefined ? {} : { keyEnv: keyEnv as string }),
    ...(directory === undefined ? {} : { directory: resolve(dirname(path), directory as string) }),
    ...(allowGrants === undefined ? {} : { allowGrants: allowGrants as boolean }),
  };
}

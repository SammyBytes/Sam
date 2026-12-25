import { dirname, resolve } from "node:path";
import { CheckConfigError, findConfigPath, isTable, readToml } from "./config";

/** What starts a flow and what bounds it. */
export interface TriggerConfig {
  /** Absolute path of the `.sb` file. */
  file: string;
  tokenLimit?: number;
  maxRunsPerDay?: number;
  /** The operator accepts that this trigger starts a flow that writes. */
  allowWrites: boolean;
}

export interface WebhookConfig extends TriggerConfig {
  path: string;
  /** Environment variable that holds the secret. */
  secretEnv: string;
  auth: "bearer" | "hmac-sha256";
  signatureHeader?: string;
  timestampHeader?: string;
}

export interface ScheduleConfig extends TriggerConfig {
  name: string;
  cron: string;
  timezone: string;
}

/** Present when runs wait for a person instead of being denied at once. */
export interface ApprovalConfig {
  /** Environment variable that holds what a person needs to answer. */
  secretEnv: string;
  /** An unanswered question is denied after this long. */
  timeoutMs: number;
}

export interface ServeConfig {
  /** Folder of `sam.toml`; queued events are kept under it. */
  directory: string;
  host: string;
  port: number;
  concurrency: number;
  queueLimit: number;
  shutdownTimeoutMs: number;
  retentionMs: number;
  approval?: ApprovalConfig;
  webhooks: WebhookConfig[];
  schedules: ScheduleConfig[];
}

type Table = Record<string, unknown>;

const UNITS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
const SERVE_KEYS = ["host", "port", "concurrency", "queue_limit", "shutdown_timeout", "retention", "approval", "webhook", "schedule"];
const APPROVAL_KEYS = ["secret_env", "timeout"];
/** Longer than this and a forgotten question would hold a run for too long. */
const MAX_APPROVAL_MS = 7 * 86_400_000;
const TRIGGER_KEYS = ["file", "token_limit", "max_runs_per_day", "allow_writes"];
const WEBHOOK_KEYS = [...TRIGGER_KEYS, "path", "secret_env", "auth", "signature_header", "timestamp_header"];
const SCHEDULE_KEYS = [...TRIGGER_KEYS, "name", "cron", "timezone"];

/**
 * Loads `[serve]` from the nearest `sam.toml`. Any unknown key or wrong type is
 * an error: a typo must not loosen a limit or open a route.
 *
 * @throws {@link CheckConfigError}
 */
export async function loadServeConfig(startDir: string): Promise<ServeConfig> {
  const path = await findConfigPath(startDir);
  if (path === undefined) throw new CheckConfigError("sam serve needs a sam.toml with a [serve] table.");

  const raw = await readToml(path);
  const serve = isTable(raw) ? raw.serve : undefined;
  if (!isTable(serve)) throw new CheckConfigError(`Invalid config in ${path}: a [serve] table is required`);
  return parseServe(new Reader(serve, "serve", path, SERVE_KEYS), dirname(path));
}

function parseServe(serve: Reader, directory: string): ServeConfig {
  const config: ServeConfig = {
    directory,
    host: serve.text("host") ?? "127.0.0.1",
    port: serve.count("port", 0) ?? 8787,
    concurrency: serve.count("concurrency") ?? 1,
    queueLimit: serve.count("queue_limit") ?? 100,
    shutdownTimeoutMs: serve.duration("shutdown_timeout") ?? 30_000,
    retentionMs: serve.duration("retention") ?? 7 * UNITS.d!,
    approval: parseApproval(serve),
    webhooks: serve.tables("webhook", WEBHOOK_KEYS).map((table) => parseWebhook(table, directory)),
    schedules: serve.tables("schedule", SCHEDULE_KEYS).map((table) => parseSchedule(table, directory)),
  };
  if (config.webhooks.length + config.schedules.length === 0) serve.fail("declares no webhook or schedule");
  unique(serve, config.webhooks.map((webhook) => webhook.path), "webhook path");
  unique(serve, config.schedules.map((schedule) => schedule.name), "schedule name");
  return config;
}

function parseApproval(serve: Reader): ApprovalConfig | undefined {
  const table = serve.table("approval", APPROVAL_KEYS);
  if (!table) return undefined;
  const timeoutMs = table.duration("timeout") ?? UNITS.h!;
  if (timeoutMs <= 0 || timeoutMs > MAX_APPROVAL_MS) table.fail("'timeout' must be between 1s and 7d");
  return { secretEnv: table.required("secret_env"), timeoutMs };
}

function parseTrigger(table: Reader, directory: string): TriggerConfig {
  return {
    file: resolve(directory, table.required("file")),
    tokenLimit: table.count("token_limit"),
    maxRunsPerDay: table.count("max_runs_per_day"),
    allowWrites: table.flag("allow_writes") ?? false,
  };
}

function parseWebhook(table: Reader, directory: string): WebhookConfig {
  const path = table.required("path");
  if (!/^\/[\w\-/]*$/.test(path) || /^\/(runs|approvals)/.test(path)) table.fail(`has an invalid path '${path}' ('/runs' and '/approvals' are reserved)`);
  const auth = table.text("auth") ?? "bearer";
  if (auth !== "bearer" && auth !== "hmac-sha256") table.fail(`'auth' is "bearer" or "hmac-sha256"`);
  const signatureHeader = table.text("signature_header");
  if ((auth === "hmac-sha256") !== (signatureHeader !== undefined)) table.fail("'signature_header' goes with auth = \"hmac-sha256\"");
  const timestampHeader = table.text("timestamp_header");
  if (timestampHeader !== undefined && auth !== "hmac-sha256") table.fail("'timestamp_header' needs auth = \"hmac-sha256\"");

  return { ...parseTrigger(table, directory), path, secretEnv: table.required("secret_env"), auth: auth as WebhookConfig["auth"], signatureHeader, timestampHeader };
}

function parseSchedule(table: Reader, directory: string): ScheduleConfig {
  const name = table.required("name");
  if (!/^[\w-]+$/.test(name)) table.fail("'name' takes letters, digits, '_' and '-'");
  return { ...parseTrigger(table, directory), name, cron: table.required("cron"), timezone: table.text("timezone") ?? "UTC" };
}

function unique(reader: Reader, values: string[], what: string): void {
  const repeated = values.find((value, index) => values.indexOf(value) !== index);
  if (repeated !== undefined) reader.fail(`repeats the ${what} '${repeated}'`);
}

/** Typed access to one TOML table. */
class Reader {
  constructor(
    private readonly values: Table,
    private readonly name: string,
    private readonly path: string,
    allowed: readonly string[],
  ) {
    const unknown = Object.keys(values).find((key) => !allowed.includes(key));
    if (unknown) this.fail(`has an unknown key '${unknown}'`);
  }

  fail(reason: string): never {
    throw new CheckConfigError(`Invalid config in ${this.path}: [${this.name}] ${reason}`);
  }

  text(key: string): string | undefined {
    const value = this.values[key];
    if (value === undefined) return undefined;
    if (typeof value !== "string" || value === "") this.fail(`'${key}' must be text`);
    return value as string;
  }

  required(key: string): string {
    return this.text(key) ?? this.fail(`needs '${key}'`);
  }

  count(key: string, minimum = 1): number | undefined {
    const value = this.values[key];
    if (value === undefined) return undefined;
    if (!Number.isInteger(value) || (value as number) < minimum) this.fail(`'${key}' must be a whole number from ${minimum}`);
    return value as number;
  }

  flag(key: string): boolean | undefined {
    const value = this.values[key];
    if (value !== undefined && typeof value !== "boolean") this.fail(`'${key}' must be true or false`);
    return value as boolean | undefined;
  }

  duration(key: string): number | undefined {
    const value = this.text(key);
    if (value === undefined) return undefined;
    const [, amount, unit] = /^(\d+)([smhd])$/.exec(value) ?? this.fail(`'${key}' is like "30s", "5m", "12h" or "7d"`);
    return Number(amount) * UNITS[unit!]!;
  }

  table(key: string, allowed: readonly string[]): Reader | undefined {
    const value = this.values[key];
    if (value === undefined) return undefined;
    if (!isTable(value)) this.fail(`'${key}' must be written as [serve.${key}]`);
    return new Reader(value as Table, `serve.${key}`, this.path, allowed);
  }

  tables(key: string, allowed: readonly string[]): Reader[] {
    const value = this.values[key] ?? [];
    if (!Array.isArray(value) || !value.every(isTable)) this.fail(`'${key}' must be written as [[serve.${key}]]`);
    return (value as Table[]).map((table) => new Reader(table, `serve.${key}`, this.path, allowed));
  }
}

import { loadMcpLock } from "../mcp/lockFile";
import type { ServeConfig, TriggerConfig } from "@sam-lang/analysis";
import { loadApprovalRequired, loadStoreConfig } from "@sam-lang/analysis";
import { analyze, generateCode, isCertainlyReadOnly, Parser, resolveEntryFlow, tokenize, type FlowNode, type ProgramNode } from "@sam-lang/compiler";
import { dirname } from "node:path";
import { parseCron, type Cron } from "./cron";
import type { Route } from "./http";
import { isSupported } from "./params";

export interface Loaded {
  routes: Map<string, Route>;
  schedules: { name: string; cron: Cron; trigger: TriggerConfig }[];
  /** What a person sends to answer a question; present when runs wait. */
  approvalSecret?: string;
}

/** Shorter secrets can be guessed. */
const MIN_SECRET = 16;

/**
 * Checks every trigger before anything listens, and reports all problems at once.
 *
 * @throws `Error` listing what is wrong.
 */
export async function loadTriggers(config: ServeConfig, env: Record<string, string | undefined> = process.env): Promise<Loaded> {
  const loaded: Loaded = { routes: new Map(), schedules: [] };
  const problems: string[] = [];
  const attempt = async (label: string, load: () => Promise<void>): Promise<void> => {
    try {
      await load();
    } catch (error) {
      problems.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  for (const webhook of config.webhooks) {
    await attempt(`webhook ${webhook.path}`, async () => {
      const secret = env[webhook.secretEnv] ?? "";
      if (secret.length < MIN_SECRET) throw new Error(`${webhook.secretEnv} must hold a secret of at least ${MIN_SECRET} characters`);
      const flow = await loadFlow(webhook);
      const unsupported = flow.params.find((param) => !isSupported(param.type));
      if (unsupported) throw new Error(`parameter '${unsupported.name}' cannot come from an event body`);
      loaded.routes.set(webhook.path, { webhook, secret, flow });
    });
  }
  for (const schedule of config.schedules) {
    await attempt(`schedule ${schedule.name}`, async () => {
      const flow = await loadFlow(schedule);
      if (flow.params.length > 0) throw new Error("a scheduled flow cannot take parameters");
      loaded.schedules.push({ name: schedule.name, cron: parseCron(schedule.cron, schedule.timezone), trigger: schedule });
    });
  }

  if (config.approval) {
    await attempt("approval", async () => {
      const secret = env[config.approval!.secretEnv] ?? "";
      if (secret.length < MIN_SECRET) throw new Error(`${config.approval!.secretEnv} must hold a secret of at least ${MIN_SECRET} characters`);
      // whoever sends events must not be able to approve what they cause
      if ([...loaded.routes.values()].some((route) => route.secret === secret)) throw new Error("it must not be the same secret as a webhook's");
      loaded.approvalSecret = secret;
    });
  }

  if (problems.length > 0) throw new Error(problems.join("\n"));
  return loaded;
}

async function loadFlow(trigger: TriggerConfig): Promise<FlowNode> {
  const program = new Parser(tokenize(await Bun.file(trigger.file).text())).parse();
  const errors = analyze(program).filter((diagnostic) => diagnostic.severity === "error");
  if (errors.length > 0) throw new Error(errors.map((diagnostic) => diagnostic.message).join(" "));
  generateCode(program, { sourceDir: dirname(trigger.file), mcpLock: loadMcpLock(trigger.file), requireApproval: await loadApprovalRequired(dirname(trigger.file)), storePolicy: await loadStoreConfig(dirname(trigger.file)) });

  if (!trigger.allowWrites && canWrite(program)) {
    throw new Error('the flow may write (a `publish`, a writing api or tool, a store `append`, or an agent without permission_mode: "plan"); add allow_writes = true to accept that');
  }
  return resolveEntryFlow(program, undefined);
}

function publishes(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  return (value as { type?: unknown }).type === "PublishExpression" || Object.values(value).some(publishes);
}

function appends(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const node = value as { type?: unknown; operation?: unknown };
  return (node.type === "StoreCallExpression" && node.operation === "append") || Object.values(value).some(appends);
}

/** An event is untrusted input, so writing is something the operator opts into. */
export function canWrite(program: ProgramNode): boolean {
  // `publish` pushes, opens a pull request or writes a file, with no agent involved
  return publishes(program.body) || appends(program.body) || program.body.some((node) => {
    if (node.type === "ApiDeclaration") return node.method !== "GET";
    if (node.type === "McpDeclaration") return node.tools.some((tool) => tool.mutates);
    return node.type === "AgentDeclaration" && !isCertainlyReadOnly(node);
  });
}

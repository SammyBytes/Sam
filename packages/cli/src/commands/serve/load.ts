import type { ServeConfig, TriggerConfig } from "@sam-lang/analysis";
import { loadApprovalRequired } from "@sam-lang/analysis";
import { analyze, generateCode, Parser, resolveEntryFlow, tokenize, type AgentNode, type FlowNode, type ProgramNode } from "@sam-lang/compiler";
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
  generateCode(program, { sourceDir: dirname(trigger.file), requireApproval: await loadApprovalRequired(dirname(trigger.file)) });

  if (!trigger.allowWrites && canWrite(program)) {
    throw new Error('the flow may write (a writing api, or an agent without permission_mode: "plan"); add allow_writes = true to accept that');
  }
  return resolveEntryFlow(program, undefined);
}

/** An event is untrusted input, so writing is something the operator opts into. */
export function canWrite(program: ProgramNode): boolean {
  return program.body.some((node) => {
    if (node.type === "ApiDeclaration") return node.method !== "GET";
    return node.type === "AgentDeclaration" && !isReadOnly(node);
  });
}

/**
 * Only what is certainly read-only: the mock runner, an HTTP provider, or a
 * runner told `permission_mode: "plan"`. A runner left to its own settings,
 * such as `opencode`, may write.
 */
function isReadOnly(agent: AgentNode): boolean {
  const text = new Map<string, string>();
  for (const { name, value } of agent.properties) {
    if (name === "capabilities") return false;
    if (value.type === "PermissionsBlock" && value.value.allowWrites === true) return false;
    if (value.type === "StringLiteral" || value.type === "Identifier") text.set(name, value.value);
  }
  if (/\b(Bash|Edit|Write)\b/.test(text.get("allowed_tools") ?? "")) return false;

  const runner = text.get("runner");
  return runner === undefined || runner === "mock" || text.get("permission_mode") === "plan";
}

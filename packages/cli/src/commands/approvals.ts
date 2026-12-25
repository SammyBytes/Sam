/** `sam approvals`, `sam approve <id>` and `sam deny <id>`: the person's side of `sam serve`. */
import { CheckConfigError, loadServeConfig } from "@sam-lang/analysis";
import { defineCommand } from "citty";
import { resolve } from "node:path";
import { ExitCode } from "../exitCodes";
import type { PendingApproval } from "./serve/approvals";

const dir = { type: "positional", required: false, description: "Project folder (default: this one)" } as const;
const id = { type: "positional", required: true, description: "The id `sam approvals` shows" } as const;

export const list = defineCommand({
  meta: { name: "approvals", description: "Show what running flows are waiting to be approved" },
  args: { dir },
  async run({ args }) {
    const { approvals } = (await call(args.dir, "/approvals")) as { approvals: PendingApproval[] };
    console.log(approvals.length === 0 ? "Nothing is waiting." : approvals.map(describe).join("\n\n"));
  },
});

export const approve = decision("approve", true);
export const deny = decision("deny", false);

function decision(name: string, approved: boolean) {
  return defineCommand({
    meta: { name, description: `${approved ? "Approve" : "Deny"} a waiting question of \`sam serve\`` },
    args: { id, dir },
    async run({ args }) {
      await call(args.dir, `/approvals/${encodeURIComponent(args.id)}`, { method: "POST", body: JSON.stringify({ approved }) });
      console.log(approved ? "Approved." : "Denied.");
    },
  });
}

/** Exactly what is being approved, before the person answers. */
export function describe({ id, trigger, message, data, expiresAt }: PendingApproval): string {
  return `${id}\n  ${trigger}: ${message}\n  ${data.replaceAll("\n", "\n  ")}\n  denied by itself at ${new Date(expiresAt).toLocaleString()}`;
}

/** Talks to the server of this project with the person's secret. Exits on failure. */
async function call(directory: string | undefined, path: string, init: RequestInit = {}): Promise<unknown> {
  try {
    const { approval, host, port } = await loadServeConfig(resolve(directory ?? "."));
    if (!approval) throw new CheckConfigError("This project has no [serve.approval], so nothing waits.");
    const secret = process.env[approval.secretEnv];
    if (!secret) throw new CheckConfigError(`Set ${approval.secretEnv} to answer.`);

    const address = host === "0.0.0.0" ? "127.0.0.1" : host;
    const response = await fetch(`http://${address}:${port}${path}`, { ...init, headers: { authorization: `Bearer ${secret}` }, redirect: "error" });
    if (response.status === 404) throw new Error("Not found: it was already answered, it expired, or the secret is not the server's.");
    if (!response.ok) throw new Error(`sam serve answered ${response.status}.`);
    return await response.json();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(error instanceof CheckConfigError ? ExitCode.Usage : ExitCode.Internal);
  }
}

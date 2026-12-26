import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import type { CapabilityConfig, ForgeCapabilityConfig, VcsCapabilityConfig } from "../capabilities";

export interface RunPolicy {
  vcs?: VcsCapabilityConfig;
  forge?: ForgeCapabilityConfig;
}

/** Picks the agent's `vcs` and `forge` and refuses combinations the runtime cannot carry out. */
export function runPolicy(agentName: string, capabilities: CapabilityConfig[]): Result<RunPolicy, AgentError> {
  const vcs = capabilities.find((c): c is VcsCapabilityConfig => c.kind === "vcs");
  const forge = capabilities.find((c): c is ForgeCapabilityConfig => c.kind === "forge");
  const refuse = (capability: string, message: string) => err<AgentError>({ code: "CAPABILITY_ERROR", agentName, capability, message });

  if (vcs && vcs.provider !== "git" && vcs.provider !== "directory") {
    return refuse(vcs.name, `vcs provider '${vcs.provider}' is not supported by agent '${agentName}'.`);
  }
  const publish = vcs?.publish ?? "none";
  // a shared copy is published by `publish` in the flow, not by an agent
  if (!vcs || publish === "none" || vcs.share === "run") return ok({ vcs, forge });

  if (vcs.mode !== "worktree") {
    return refuse(vcs.name, `vcs '${vcs.name}' uses 'publish: ${publish}', which requires 'mode: worktree'.`);
  }
  if (publish === "pr" && !forge) {
    return err({ code: "CAPABILITY_MISSING", agentName, capability: "forge", message: `vcs '${vcs.name}' uses 'publish: pr', but agent '${agentName}' has no forge capability.` });
  }
  if (publish === "pr" && forge?.provider !== "github") {
    return refuse(forge?.name ?? "forge", `forge provider '${forge?.provider}' is not supported by agent '${agentName}'.`);
  }
  return ok({ vcs, forge });
}

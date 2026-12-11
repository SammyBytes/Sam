import type {
  CapabilityKindValue,
  ForgeAuthKind,
  VcsModeKind,
  VcsPublishKind,
} from "@sam-lang/spec";

/** Common fields every capability instance carries. */
interface CapabilityBase {
  name: string;
  kind: CapabilityKindValue | (string & {});
  provider: string;
}

/** A `vcs` instance emitted by the compiler. */
export interface VcsCapabilityConfig extends CapabilityBase {
  kind: "vcs";
  mode?: VcsModeKind;
  base?: string;
  root?: string;
  publish?: VcsPublishKind;
  /** Commands the runtime runs in the worktree before reporting success. */
  verify?: string[];
}

/** A `forge` instance emitted by the compiler. */
export interface ForgeCapabilityConfig extends CapabilityBase {
  kind: "forge";
  auth?: ForgeAuthKind;
  repository?: string;
}

/** A `sandbox` instance emitted by the compiler. */
export interface SandboxCapabilityConfig extends CapabilityBase {
  kind: "sandbox";
  image?: string;
  memory?: string;
  network?: string;
}

export type CapabilityConfig =
  | VcsCapabilityConfig
  | ForgeCapabilityConfig
  | SandboxCapabilityConfig;

/** Runtime-owned worktree information returned next to an agent value. */
export interface VcsSessionInfo {
  /** Absolute path of the worktree the agent ran in. */
  path: string;
  /** Branch created for the worktree. */
  branch: string;
}

/** Runtime-owned forge information returned after a pull request is opened. */
export interface ForgeSessionInfo {
  /** URL returned by the forge, never typed by the agent. */
  pr_url: string;
  /** Pull request number when the forge returns one. */
  number?: number;
}

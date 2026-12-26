import type {
  CapabilityKindValue,
  ForgeAuthKind,
  VcsKeepKind,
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
  /** `run`: one worktree for every agent of the run that uses this capability. */
  share?: "run";
  base?: string;
  root?: string;
  publish?: VcsPublishKind;
  /** Open the pull request as a draft; only valid with `publish: pr`. */
  draft?: boolean;
  /** Labels put on the pull request; only valid with `publish: pr`. */
  labels?: string[];
  /** Whether the worktree survives teardown. Defaults to `on-success`. */
  keep?: VcsKeepKind;
  /** Commands the runtime runs in the worktree before reporting success. */
  verify?: string[];
  /** How many times a failed `verify` is handed back to the agent before giving up. */
  verifyRetries?: number;
  /** A person says yes before `publish`; only with `share: run`. */
  approve?: boolean;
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

/** A `document` instance: a file `publish` writes. */
export interface DocumentCapabilityConfig extends CapabilityBase {
  kind: "document";
  /** Inside the project, relative to it. */
  path?: string;
  /** A person says yes before `publish` writes it. */
  approve?: boolean;
}

export type CapabilityConfig =
  | VcsCapabilityConfig
  | ForgeCapabilityConfig
  | SandboxCapabilityConfig
  | DocumentCapabilityConfig;

/** Runtime-owned worktree information returned next to an agent value. */
export interface VcsSessionInfo {
  /** Absolute path of the worktree the agent ran in. */
  path: string;
  /** Branch created for the worktree. */
  branch: string;
  /** True when the worktree still exists after teardown. */
  kept?: boolean;
}

/** Runtime-owned forge information returned after a pull request is opened. */
export interface ForgeSessionInfo {
  /** URL returned by the forge, never typed by the agent. */
  pr_url: string;
  /** Pull request number when the forge returns one. */
  number?: number;
  /** True when the pull request was opened as a draft. */
  draft?: boolean;
}

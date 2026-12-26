/**
 * Capability kinds and the providers that implement them.
 *
 * @remarks
 * The language names the kind (`vcs`, `forge`, `sandbox`), never the backend.
 * A backend such as `git` is a value of the declaration's `provider` property,
 * so adding one does not change the grammar.
 */
export const CapabilityKind = {
  VCS: "vcs",
  FORGE: "forge",
  SANDBOX: "sandbox",
  DOCUMENT: "document",
} as const;

/** A value from {@link CapabilityKind}. */
export type CapabilityKindValue =
  (typeof CapabilityKind)[keyof typeof CapabilityKind];

/**
 * Version-control backends accepted by `vcs { provider: ... }`.
 *
 * @remarks
 * `directory` copies the folder and needs no version control; it only works with `share: run`. `svn` and `hg` are
 * reserved for later providers.
 */
export const VcsProvider = {
  GIT: "git",
  DIRECTORY: "directory",
} as const;

/** A value from {@link VcsProvider}. */
export type VcsProviderKind =
  (typeof VcsProvider)[keyof typeof VcsProvider];

/** Where the agent runs for a `vcs` capability. */
export const VcsMode = {
  IN_PLACE: "in-place",
  WORKTREE: "worktree",
} as const;

/** A value from {@link VcsMode}. */
export type VcsModeKind = (typeof VcsMode)[keyof typeof VcsMode];

/** What the runtime does with the changes after a successful agent run. */
export const VcsPublish = {
  NONE: "none",
  COMMIT: "commit",
  PUSH: "push",
  PR: "pr",
} as const;

/** A value from {@link VcsPublish}. */
export type VcsPublishKind = (typeof VcsPublish)[keyof typeof VcsPublish];

/** Whether a `vcs` worktree survives teardown. */
export const VcsKeep = {
  ALWAYS: "always",
  ON_SUCCESS: "on-success",
  NEVER: "never",
} as const;

/** A value from {@link VcsKeep}. */
export type VcsKeepKind = (typeof VcsKeep)[keyof typeof VcsKeep];

/** Who shares a `vcs` worktree. Without `share`, each agent gets its own. */
export const VcsShare = {
  /** One worktree for every agent of the run. */
  RUN: "run",
} as const;

/** Hosting backends accepted by `forge { provider: ... }`. */
export const ForgeProvider = {
  GITHUB: "github",
} as const;

/** A value from {@link ForgeProvider}. */
export type ForgeProviderKind =
  (typeof ForgeProvider)[keyof typeof ForgeProvider];

/** Authentication sources accepted by `forge { auth: ... }`. */
export const ForgeAuth = {
  AUTO: "auto",
  APP: "app",
  TOKEN: "token",
  NONE: "none",
} as const;

/** A value from {@link ForgeAuth}. */
export type ForgeAuthKind = (typeof ForgeAuth)[keyof typeof ForgeAuth];

/** Formats a `document { provider: ... }` can be written in. */
export const DocumentProvider = {
  MARKDOWN: "markdown",
} as const;

/** A value from {@link DocumentProvider}. */
export type DocumentProviderKind =
  (typeof DocumentProvider)[keyof typeof DocumentProvider];

/** Sandbox backends accepted by `sandbox { provider: ... }`. */
export const SandboxProvider = {
  LOCAL: "local",
} as const;

/** A value from {@link SandboxProvider}. */
export type SandboxProviderKind =
  (typeof SandboxProvider)[keyof typeof SandboxProvider];

/**
 * Kinds each capability kind requires in the same run.
 *
 * @remarks
 * Prerequisites are declared here so the compiler and runtime can order
 * instances without embedding kind-specific rules. The graph must stay acyclic;
 * `contracts.test.ts` enforces that invariant. Order inside the list is not
 * semantic, and a kind may depend on at most one instance of another kind.
 */
export const CAPABILITY_REQUIRES: Readonly<
  Record<CapabilityKindValue, readonly CapabilityKindValue[]>
> = Object.freeze({
  [CapabilityKind.VCS]: Object.freeze([]),
  [CapabilityKind.FORGE]: Object.freeze([]),
  [CapabilityKind.SANDBOX]: Object.freeze([CapabilityKind.VCS]),
  [CapabilityKind.DOCUMENT]: Object.freeze([]),
});

/** Closed sets of words a capability accepts. */

import { CapabilityKind, DocumentProvider, ForgeAuth, ForgeProvider, SandboxProvider, VcsKeep, VcsShare, VcsMode, VcsProvider, VcsPublish } from "@sam-lang/spec";

export const CAPABILITY_KINDS = new Set<string>(Object.values(CapabilityKind));

export const CAPABILITY_PROPERTIES: Record<string, Set<string>> = {
  [CapabilityKind.VCS]: new Set([
    "provider",
    "mode",
    "base",
    "root",
    "publish",
    "draft",
    "labels",
    "approve",
    "keep",
    "share",
    "verify",
    "verify_retries",
  ]),
  [CapabilityKind.FORGE]: new Set(["provider", "auth", "repository"]),
  [CapabilityKind.DOCUMENT]: new Set(["provider", "path", "approve"]),
  [CapabilityKind.SANDBOX]: new Set([
    "provider",
    "image",
    "memory",
    "network",
  ]),
};

/** Property names accepted by each capability kind. */
export const CAPABILITY_PROPERTY_NAMES: Record<string, readonly string[]> =
  Object.freeze(
    Object.fromEntries(
      Object.entries(CAPABILITY_PROPERTIES).map(([kind, names]) => [
        kind,
        Object.freeze([...names]),
      ]),
    ),
  );

export const VCS_PROVIDERS = new Set<string>(Object.values(VcsProvider));

export const VCS_MODES = new Set<string>(Object.values(VcsMode));

export const VCS_PUBLISH_VALUES = new Set<string>(Object.values(VcsPublish));

export const VCS_KEEP_VALUES = new Set<string>(Object.values(VcsKeep));

export const VCS_SHARE_VALUES = new Set<string>(Object.values(VcsShare));

export const FORGE_PROVIDERS = new Set<string>(Object.values(ForgeProvider));

export const FORGE_AUTH_VALUES = new Set<string>(Object.values(ForgeAuth));

export const DOCUMENT_PROVIDERS = new Set<string>(Object.values(DocumentProvider));

export const SANDBOX_PROVIDERS = new Set<string>(Object.values(SandboxProvider));

/** What each kind of capability requires. */

import { syntaxError } from "@sam-lang/diagnostics";
import { CapabilityKind } from "@sam-lang/spec";
import type { CapabilityPropertyNode } from "../../ast";
import type { Token } from "../../../lexer/tokens";
import { VCS_PROVIDERS, VCS_MODES, VCS_PUBLISH_VALUES, VCS_KEEP_VALUES, VCS_SHARE_VALUES, FORGE_PROVIDERS, FORGE_AUTH_VALUES, SANDBOX_PROVIDERS, DOCUMENT_PROVIDERS } from "./keys";

export function validateCapability(
  kindToken: Token,
  nameToken: Token,
  properties: CapabilityPropertyNode[],
): void {
  const byName = new Map(properties.map((prop) => [prop.name, prop]));
  const provider = byName.get("provider");

  if (!provider) {
    syntaxError(
      `SyntaxError: Missing required property 'provider' in ${kindToken.value} '${nameToken.value}'.`,
    );
  }

  const providerName = String(provider.value.value);
  const label = `${kindToken.value} '${nameToken.value}'`;

  switch (kindToken.value) {
    case CapabilityKind.VCS:
      assertOneOf(providerName, VCS_PROVIDERS, "provider", label);
      if (byName.has("mode")) {
        assertOneOf(
          String(byName.get("mode")?.value.value),
          VCS_MODES,
          "mode",
          label,
        );
      }
      if (byName.has("publish")) {
        assertOneOf(
          String(byName.get("publish")?.value.value),
          VCS_PUBLISH_VALUES,
          "publish",
          label,
        );
      }
      if (byName.has("keep")) {
        assertOneOf(
          String(byName.get("keep")?.value.value),
          VCS_KEEP_VALUES,
          "keep",
          label,
        );
      }
      if (byName.has("share")) {
        assertOneOf(String(byName.get("share")?.value.value), VCS_SHARE_VALUES, "share", label);
      }
      if (
        byName.has("draft") &&
        byName.get("draft")?.value.type !== "BooleanLiteral"
      ) {
        syntaxError(
          `SyntaxError: 'draft' in ${label} must be true or false.`,
        );
      }
      assertStringOrEnv(byName.get("root"), "root", label);
      assertStringOrEnv(byName.get("base"), "base", label);
      if (
        byName.has("verify") &&
        byName.get("verify")?.value.type !== "StringList"
      ) {
        syntaxError(
          `SyntaxError: 'verify' in ${label} must be a list of strings, e.g. verify: ["bun test"].`,
        );
      }
      assertRetries(byName.get("verify_retries"), label);
      assertLabels(byName.get("labels"), label);
      assertBoolean(byName.get("approve"), "approve", label);
      break;

    case CapabilityKind.FORGE:
      assertOneOf(providerName, FORGE_PROVIDERS, "provider", label);
      if (byName.has("auth")) {
        assertOneOf(
          String(byName.get("auth")?.value.value),
          FORGE_AUTH_VALUES,
          "auth",
          label,
        );
      }
      assertStringOrEnv(byName.get("repository"), "repository", label);
      break;

    case CapabilityKind.DOCUMENT:
      assertOneOf(providerName, DOCUMENT_PROVIDERS, "provider", label);
      assertDocumentPath(byName.get("path"), label);
      assertBoolean(byName.get("approve"), "approve", label);
      break;

    case CapabilityKind.SANDBOX:
      assertOneOf(providerName, SANDBOX_PROVIDERS, "provider", label);
      assertStringOrEnv(byName.get("image"), "image", label);
      assertStringOrEnv(byName.get("memory"), "memory", label);
      break;
  }
}

const MAX_VERIFY_RETRIES = 5;

/** Every retry is a full model call, so the number is small and written out. */
function assertRetries(property: CapabilityPropertyNode | undefined, label: string): void {
  if (!property) return;
  const value = property.value.type === "NumberLiteral" ? property.value.value : NaN;
  if (!Number.isInteger(value) || value < 0 || value > MAX_VERIFY_RETRIES) {
    syntaxError(`SyntaxError: 'verify_retries' in ${label} must be a whole number from 0 to ${MAX_VERIFY_RETRIES}.`);
  }
}

function assertBoolean(property: CapabilityPropertyNode | undefined, name: string, label: string): void {
  if (property && property.value.type !== "BooleanLiteral") {
    syntaxError(`SyntaxError: '${name}' in ${label} must be true or false.`);
  }
}

/** Written in the source, so where a flow writes can be read before it runs. */
function assertDocumentPath(property: CapabilityPropertyNode | undefined, label: string): void {
  const path = property?.value.type === "StringLiteral" ? property.value.value : "";
  const parts = path.split(/[\\/]/);
  if (!path.endsWith(".md") || /^([\\/]|[A-Za-z]:)/.test(path) || parts.includes("..")) {
    syntaxError(`SyntaxError: 'path' in ${label} must be a .md file inside the project, e.g. path: "reports/review.md".`);
  }
}

/** GitHub caps a label at 50 characters. */
function assertLabels(property: CapabilityPropertyNode | undefined, label: string): void {
  if (!property) return;
  const value = property.value.type === "StringList" ? property.value.value : [];
  if (value.length === 0 || value.some((name) => name.trim() === "" || name.length > 50)) {
    syntaxError(`SyntaxError: 'labels' in ${label} must be a list of names of up to 50 characters, e.g. labels: ["bot"].`);
  }
}

function assertOneOf(
  value: string,
  allowed: Set<string>,
  property: string,
  label: string,
): void {
  if (!allowed.has(value)) {
    syntaxError(
      `SyntaxError: Invalid '${property}' value '${value}' in ${label}. Expected one of: ${[...allowed].join(", ")}.`,
    );
  }
}

function assertStringOrEnv(
  property: CapabilityPropertyNode | undefined,
  name: string,
  label: string,
): void {
  if (
    property &&
    property.value.type !== "StringLiteral" &&
    property.value.type !== "EnvLiteral"
  ) {
    syntaxError(
      `SyntaxError: '${name}' in ${label} must be a string or env("...").`,
    );
  }
}

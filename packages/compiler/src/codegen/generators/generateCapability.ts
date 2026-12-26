import type {
  CapabilityNode,
  CapabilityPropertyNode,
} from "../../parser/ast";
import { formatStringOrEnv } from "../helper";

/** Emits one capability object for the runtime registry. */
export function generateCapability(node: CapabilityNode): string {
  const props = new Map(node.properties.map((prop) => [prop.name, prop]));
  const fields: string[] = [
    `name: ${JSON.stringify(node.name)}`,
    `kind: ${JSON.stringify(node.kind)}`,
    `provider: ${JSON.stringify(String(props.get("provider")?.value.value))}`,
  ];

  const mode = props.get("mode");
  if (mode) fields.push(`mode: ${JSON.stringify(String(mode.value.value))}`);

  const publish = props.get("publish");
  if (publish) {
    fields.push(`publish: ${JSON.stringify(String(publish.value.value))}`);
  }

  const keep = props.get("keep");
  if (keep) fields.push(`keep: ${JSON.stringify(String(keep.value.value))}`);

  const share = props.get("share");
  if (share) fields.push(`share: ${JSON.stringify(String(share.value.value))}`);

  const draft = props.get("draft");
  if (draft) fields.push(`draft: ${JSON.stringify(draft.value.value)}`);

  const approve = props.get("approve");
  if (approve) fields.push(`approve: ${JSON.stringify(approve.value.value)}`);

  const retries = props.get("verify_retries");
  if (retries) fields.push(`verifyRetries: ${JSON.stringify(retries.value.value)}`);

  const auth = props.get("auth");
  if (auth) fields.push(`auth: ${JSON.stringify(String(auth.value.value))}`);

  for (const name of [
    "root",
    "path",
    "base",
    "repository",
    "image",
    "memory",
    "network",
    "verify",
    "labels",
  ]) {
    const prop = props.get(name);
    if (!prop) continue;
    fields.push(`${name}: ${formatCapabilityValue(prop)}`);
  }

  return `{ ${fields.join(", ")} }`;
}

function formatCapabilityValue(prop: CapabilityPropertyNode): string {
  if (
    prop.value.type === "StringLiteral" ||
    prop.value.type === "EnvLiteral"
  ) {
    return formatStringOrEnv(prop.value);
  }
  if (prop.value.type === "StringList") {
    return `[${prop.value.value.map((item) => JSON.stringify(item)).join(", ")}]`;
  }
  return JSON.stringify(prop.value.value);
}

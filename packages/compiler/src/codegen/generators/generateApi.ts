import type { ApiNode } from "../../parser/ast";
import { formatStringOrEnv } from "../helper";

/** Variable that holds an `api` declaration. `$` keeps it apart from any name a program can write. */
export function apiVariableName(name: string): string {
  return `api$${name}`;
}

/** Emits the descriptor `call` sends from. The token stays an `env()` read. */
export function generateApi(node: ApiNode): string {
  const fields = [
    `name: ${JSON.stringify(node.name)}`,
    `method: ${JSON.stringify(node.method)}`,
    `baseUrl: ${formatStringOrEnv(node.baseUrl)}`,
    `path: ${JSON.stringify(node.path)}`,
    `params: ${JSON.stringify(node.params.map((param) => param.name))}`,
    ...optional("body", node.body),
    ...(node.token ? [`token: ${formatStringOrEnv(node.token)}`] : []),
    ...optional("tokenHeader", node.tokenHeader),
    ...(node.returns ? [`returns: ${node.returns}Schema`] : []),
    `timeoutMs: ${node.timeoutMs}`,
    `retries: ${node.retries}`,
    ...optional("idempotencyHeader", node.idempotencyHeader),
    `maxCalls: ${node.maxCalls}`,
  ];
  return `const ${apiVariableName(node.name)} = defineApi({ ${fields.join(", ")} });`;
}

function optional(key: string, value: string | undefined): string[] {
  return value === undefined ? [] : [`${key}: ${JSON.stringify(value)}`];
}

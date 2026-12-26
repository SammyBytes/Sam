import { semanticError } from "@sam-lang/diagnostics";

export function refuseMcp(server: string): never {
  semanticError(`MCP is not implemented yet: '${server}' cannot be compiled or run.`);
}

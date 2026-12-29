import type { Diagnostic } from "@sam-lang/diagnostics";
import { deniesByDefault, type ProgramNode } from "../parser/ast";
import { mayRunCommands } from "./agentReach";

/** Says when a program keeps encrypted records and also runs an agent with a shell. */
export function analyzeStoreKeyReach(program: ProgramNode): Diagnostic[] {
  const sealed = new Set(
    program.body.flatMap((node) => (node.type === "SchemaDeclaration" && node.fields.some((field) => field.sensitive) ? [node.name] : [])),
  );
  const store = program.body.find((node) => node.type === "StoreDeclaration" && node.provider === "sqlite" && (node.keyEnv !== undefined || sealed.has(node.schema)));
  if (!store) return [];

  return program.body.flatMap((node) =>
    node.type === "AgentDeclaration" && mayRunCommands(node, deniesByDefault(program.edition))
      ? [
          {
            code: "lint/store-key-reach",
            severity: "warning" as const,
            message: `Agent '${node.name}' may run commands, as the same user as the encrypted store '${store.name}': it can delete the file and look for the key.`,
            help: "Run it without commands, or as another user or in a sandbox.",
            ...(node.span ? { span: node.span } : {}),
          },
        ]
      : [],
  );
}

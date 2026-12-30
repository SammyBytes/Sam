import type { ProgramNode } from "../parser/ast";
import { deniesByDefault } from "../parser/ast";
import { generateFlow } from "./generators/flow/generateFlow";
import { generateAgent } from "./generators/generateAgent";
import { generateStore } from "./generators/generateStore";
import { generateMcp } from "./generators/generateMcp";
import { generateApi } from "./generators/generateApi";
import { generateCapability } from "./generators/generateCapability";
import { generateCheck } from "./generators/generateCheck";
import { generateProvider } from "./generators/generateProvider";
import { generateSchema } from "./generators/generateSchema";
import { checkMcpCalls } from "./mcpLock";
import type { CodegenOptions } from "./options";

/** The generated code of a program's declarations, grouped by where it goes. */
export interface Parts {
  schemas: string[];
  agents: string[];
  providers: string[];
  capabilities: string[];
  checks: string[];
  apis: string[];
  servers: string[];
  stores: string[];
  flows: string[];
}

type Declaration = ProgramNode["body"][number];

interface Context {
  options?: CodegenOptions;
  flowNames: Set<string>;
  denyByDefault: boolean;
  /** Schemas with a `unique` field. */
  keyed: ReadonlySet<string>;
}

/**
 * One entry per kind of declaration: a new one does not compile until it says
 * where its code goes.
 */
const EMITTERS: {
  [Kind in Declaration["type"]]: [keyof Parts, (node: Extract<Declaration, { type: Kind }>, context: Context) => string];
} = {
  SchemaDeclaration: ["schemas", (node, { keyed }) => generateSchema(node, keyed)],
  AgentDeclaration: ["agents", (node, { options, denyByDefault }) => generateAgent(node, { ...options, denyByDefault })],
  ProviderDeclaration: ["providers", (node) => generateProvider(node)],
  CapabilityDeclaration: ["capabilities", (node) => generateCapability(node)],
  CheckDeclaration: ["checks", (node) => generateCheck(node)],
  ApiDeclaration: ["apis", (node) => generateApi(node)],
  StoreDeclaration: ["stores", (node) => generateStore(node)],
  McpDeclaration: ["servers", (node, { options }) => generateMcp(node, options?.mcpLock)],
  FlowDeclaration: ["flows", (node, { options, flowNames }) => generateFlow(node, flowNames, { instrument: options?.instrument })],
};

/** Names that become one variable or lookup key in the output must be unique. */
const UNIQUE: Partial<Record<Declaration["type"], string>> = {
  FlowDeclaration: "flow",
  ProviderDeclaration: "provider",
  CapabilityDeclaration: "capability",
};

function keyedSchemas(program: ProgramNode): Set<string> {
  return new Set(program.body.flatMap((node) => (node.type === "SchemaDeclaration" && node.fields.some((field) => field.unique) ? [node.name] : [])));
}

export function emitDeclarations(program: ProgramNode, options?: CodegenOptions): Parts {
  checkMcpCalls(program, options?.mcpLock);
  const parts: Parts = { schemas: [], agents: [], providers: [], capabilities: [], checks: [], apis: [], servers: [], stores: [], flows: [] };
  const context: Context = { options, flowNames: uniqueNames(program), denyByDefault: deniesByDefault(program.edition), keyed: keyedSchemas(program) };

  for (const node of program.body) {
    const emitter = EMITTERS[node.type] as [keyof Parts, (node: Declaration, context: Context) => string] | undefined;
    if (!emitter) continue;
    const [group, emit] = emitter;
    parts[group].push(emit(node, context));
  }
  return parts;
}

/** Refuses repeated names and returns those of the flows, which call each other. */
function uniqueNames(program: ProgramNode): Set<string> {
  const seen = new Map<string, Set<string>>();
  for (const node of program.body) {
    const kind = UNIQUE[node.type];
    if (!kind) continue;
    const names = seen.get(kind) ?? new Set<string>();
    if (names.has(node.name)) throw new Error(`Duplicate ${kind} name: ${node.name}`);
    seen.set(kind, names.add(node.name));
  }
  return seen.get("flow") ?? new Set();
}

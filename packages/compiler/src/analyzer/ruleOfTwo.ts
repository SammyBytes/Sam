import type { Diagnostic, SourceSpan } from "@sam-lang/diagnostics";
import type { AgentNode, ApiCallExpressionNode, McpCallExpressionNode, ApiNode, FlowNode, ProgramNode, PublishExpressionNode, SchemaNode, UseExpressionNode } from "../parser/ast";
import { declaredToAct } from "./agentReach";
import { visit } from "./visit";

/** What is known about a value inside one flow. */
interface Labels {
  /** Came from outside: an `api`, a file, or a model that read such a thing. */
  untrusted: boolean;
  /** Came from data with `sensitive` fields. */
  sensitive: boolean;
  /** Agents that wrote it after seeing both of the above. */
  exposed: Set<string>;
}

interface Declarations {
  agents: Map<string, AgentNode>;
  apis: Map<string, ApiNode>;
  sensitiveSchemas: Set<string>;
  /** Stores whose records have `sensitive` fields. */
  sensitiveStores: Set<string>;
  /** Destinations that ask a person before anything is published. */
  approvedDestinations: Set<string>;
  /** `server.tool` entries marked `mut`. */
  mutatingTools: Set<string>;
}

type Report = (message: string, span?: SourceSpan) => void;

/**
 * Warns when one step has untrusted input, sensitive data and a way to change
 * or send something (`docs/proposals/security.md`, S2).
 *
 * @remarks
 * It follows values through `let` and `for` inside one flow, not into another
 * flow, and can report flows that are safe.
 */
export function analyzeRuleOfTwo(program: ProgramNode): Diagnostic[] {
  const declarations = declarationsOf(program);
  const found: Diagnostic[] = [];
  const report: Report = (message, span) =>
    found.push({
      code: "lint/rule-of-two",
      severity: "warning",
      message,
      span,
      help: "Remove the untrusted text, the sensitive data or the way out, or ask a person with `approve`.",
    });

  for (const node of program.body) {
    if (node.type === "FlowDeclaration") analyzeFlow(node, declarations, report);
  }
  return found;
}

function declarationsOf(program: ProgramNode): Declarations {
  const declarations: Declarations = { agents: new Map(), apis: new Map(), sensitiveSchemas: new Set(), sensitiveStores: new Set(), approvedDestinations: new Set(), mutatingTools: new Set() };
  const schemas: SchemaNode[] = [];
  for (const node of program.body) {
    if (node.type === "AgentDeclaration") declarations.agents.set(node.name, node);
    if (node.type === "ApiDeclaration") declarations.apis.set(node.name, node);
    if (node.type === "McpDeclaration") {
      for (const tool of node.tools) if (tool.mutates) declarations.mutatingTools.add(`${node.name}.${tool.name}`);
    }
    if (node.type === "SchemaDeclaration") schemas.push(node);
    if (node.type === "CapabilityDeclaration" && node.properties.some((property) => property.name === "approve" && property.value.value === true)) {
      declarations.approvedDestinations.add(node.name);
    }
  }
  // a schema that holds a sensitive one is sensitive too
  for (let size = -1; size !== declarations.sensitiveSchemas.size; ) {
    size = declarations.sensitiveSchemas.size;
    for (const schema of schemas) {
      if (schema.fields.some((field) => field.sensitive || mentions(field.fieldType, declarations.sensitiveSchemas))) {
        declarations.sensitiveSchemas.add(schema.name);
      }
    }
  }
  for (const node of program.body) {
    if (node.type === "StoreDeclaration" && declarations.sensitiveSchemas.has(node.schema)) declarations.sensitiveStores.add(node.name);
  }
  return declarations;
}

function mentions(type: unknown, names: Set<string>): boolean {
  let found = false;
  visit(type, (node) => {
    if (typeof node.name === "string" && names.has(node.name)) found = true;
  });
  return found;
}

function analyzeFlow(flow: FlowNode, declarations: Declarations, report: Report): void {
  const names = new Map<string, Labels>();
  const approved = new Set<string>();
  // each `use` is judged once, however many times its value is read
  const judged = new Map<unknown, Labels>();

  const labelsOf = (expression: unknown): Labels => {
    const labels: Labels = { untrusted: false, sensitive: false, exposed: new Set() };
    visit(expression, (node) => merge(labels, sourceLabels(node)));
    return labels;
  };

  const sourceLabels = (node: Record<string, unknown>): Labels | undefined => {
    if (node.type === "Identifier") return names.get(node.name as string);
    if (node.type === "ApiCallExpression") {
      const returns = declarations.apis.get(node.apiName as string)?.returns;
      return { untrusted: true, sensitive: declarations.sensitiveSchemas.has(returns ?? ""), exposed: new Set() };
    }
    // what was saved earlier may have come from a model or from outside
    if (node.type === "StoreCallExpression" && node.operation !== "append") {
      const private_ = node.operation !== "count" && declarations.sensitiveStores.has(node.store as string);
      return { untrusted: true, sensitive: private_, exposed: new Set() };
    }
    if (node.type === "McpCallExpression") {
      return { untrusted: true, sensitive: declarations.sensitiveSchemas.has((node.schema as string) ?? ""), exposed: new Set() };
    }
    if (node.type === "CallExpression" && (node.callee as { name?: string }).name === "file") {
      return { untrusted: true, sensitive: false, exposed: new Set() };
    }
    if (node.type === "UseExpression") return useLabels(node as unknown as UseExpressionNode);
    return undefined;
  };

  const useLabels = (use: UseExpressionNode): Labels => {
    const known = judged.get(use);
    if (known) return known;

    const input = labelsOf(use.inputPrompt);
    const labels: Labels = {
      untrusted: input.untrusted,
      sensitive: input.sensitive || declarations.sensitiveSchemas.has(use.schema ?? ""),
      exposed: new Set(input.exposed),
    };
    if (input.untrusted && input.sensitive) {
      labels.exposed.add(use.agentName);
      const agent = declarations.agents.get(use.agentName);
      if (agent && declaredToAct(agent)) {
        report(`Agent '${use.agentName}' reads untrusted text, sees sensitive data and can change files or reach the network.`, use.span);
      }
    }
    judged.set(use, labels);
    return labels;
  };

  visit(flow.body, (node) => {
    if (node.type === "LetStatement") {
      for (const name of [node.name].flat()) names.set(name as string, labelsOf(node.value));
    } else if (node.type === "ForStatement") {
      names.set(node.iterator as string, labelsOf(node.iterable));
    } else if (node.type === "ApproveExpression") {
      visit(node.value, (part) => part.type === "Identifier" && approved.add(part.name as string));
    } else if (node.type === "UseExpression") {
      useLabels(node as unknown as UseExpressionNode);
    } else if (node.type === "ApiCallExpression") {
      checkWrite(node as unknown as ApiCallExpressionNode);
    } else if (node.type === "McpCallExpression") {
      checkTool(node as unknown as McpCallExpressionNode);
    } else if (node.type === "PublishExpression") {
      checkPublish(node as unknown as PublishExpressionNode);
    }
  });

  function checkWrite(call: ApiCallExpressionNode): void {
    const api = declarations.apis.get(call.apiName);
    if (!api || api.method === "GET") return;

    const exposed = call.arguments.filter((argument) => !isApproved(argument)).flatMap((argument) => [...labelsOf(argument).exposed]);
    if (exposed.length === 0) return;
    report(`Agent '${exposed[0]}' reads untrusted text, sees sensitive data and its answer is sent with '${call.apiName}'.`, call.apiSpan);
  }

  /** A tool marked `mut` writes elsewhere, like an api that is not a `GET`. */
  function checkTool(call: McpCallExpressionNode): void {
    if (call.approve || !declarations.mutatingTools.has(`${call.server}.${call.tool}`)) return;
    const values = call.arguments.map((argument) => argument.value);
    const exposed = values.filter((value) => !isApproved(value)).flatMap((value) => [...labelsOf(value).exposed]);
    if (exposed.length === 0) return;
    report(`Agent '${exposed[0]}' reads untrusted text, sees sensitive data and its answer is sent with '${call.server}.${call.tool}'.`, call.toolSpan);
  }

  /** A title and a body leave the machine just like a request does. */
  function checkPublish(publish: PublishExpressionNode): void {
    if (declarations.approvedDestinations.has(publish.vcsName)) return;
    const exposed = [publish.title, publish.body].filter((part) => !isApproved(part)).flatMap((part) => [...labelsOf(part).exposed]);
    if (exposed.length === 0) return;
    report(`Agent '${exposed[0]}' reads untrusted text, sees sensitive data and its answer is published with '${publish.vcsName}'.`, publish.span);
  }

  function isApproved(argument: unknown): boolean {
    let found = false;
    visit(argument, (node) => {
      if (node.type === "Identifier" && approved.has(node.name as string)) found = true;
    });
    return found;
  }
}

function merge(target: Labels, source: Labels | undefined): void {
  if (!source) return;
  target.untrusted ||= source.untrusted;
  target.sensitive ||= source.sensitive;
  for (const agent of source.exposed) target.exposed.add(agent);
}

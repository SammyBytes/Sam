import { semanticError } from "@sam-lang/diagnostics";
import {
  CapabilityKind,
  VcsMode,
  VcsPublish,
} from "@sam-lang/spec";
import type {
  AgentNode,
  ApiNode,
  CapabilityNode,
  ExpressionNode,
  FlowNode,
  ForStatementNode,
  LoopExpressionNode,
  ProgramNode,
  SchemaNode,
  StatementNode,
  TypeAnnotation,
} from "../ast";
import type { LoopContext, ValidationContext } from "./context";
import { validateApi } from "./api";
import { validateFallbacks } from "./fallbacks";

const PRIMITIVE_TYPES = new Set(["string", "number", "boolean"]);

function validateTypeAnnotation(
  type: TypeAnnotation,
  schemas: Set<string>,
  contextLabel: string,
): void {
  if (type.kind === "ArrayType") {
    validateTypeAnnotation(type.elementType, schemas, contextLabel);
    return;
  }

  if (type.kind === "EnumType") {
    if (type.values.length === 0) {
      semanticError(
        `SemanticError: ${contextLabel} has an enum type with no values.`,
      );
    }
    const seen = new Set<string>();
    for (const value of type.values) {
      if (value.trim() === "") {
        semanticError(
          `SemanticError: ${contextLabel} has an empty enum value.`,
        );
      }
      if (seen.has(value)) {
        semanticError(
          `SemanticError: ${contextLabel} repeats enum value '${value}'.`,
        );
      }
      seen.add(value);
    }
    return;
  }

  if (!PRIMITIVE_TYPES.has(type.name) && !schemas.has(type.name)) {
    semanticError(
      `SemanticError: ${contextLabel} uses an undeclared type '${type.name}'.`,
    );
  }
}
function validateForLoop(
  loopNode: ForStatementNode,
  isExpression: boolean,
  ctx: ValidationContext,
): void {
  if (ctx.declaredSymbols.has(loopNode.iterator)) {
    semanticError(
      `SemanticError: Loop iterator '${loopNode.iterator}' in flow '${ctx.flowName}' conflicts with a reserved or declared identifier.`,
    );
  }

  validateExpression(loopNode.iterable, ctx);

  if (loopNode.parallel) {
    validateExpression(loopNode.parallel, ctx);
    if (loopNode.parallel.type === "Literal") {
      const val = loopNode.parallel.value;
      if (typeof val !== "number" || !Number.isInteger(val) || val <= 0) {
        semanticError(
          `SemanticError: 'parallel' concurrency limit in flow '${ctx.flowName}' must be a positive integer.`,
        );
      }
    }
  }

  const loopSymbols = new Map(ctx.declaredSymbols);
  loopSymbols.set(loopNode.iterator, "LoopIterator");

  const loopContext: LoopContext = {
    kind: "for",
    isExpression,
    hasYield: false,
    parallel: loopNode.parallel,
    ordered: loopNode.ordered,
  };

  validateStatements(loopNode.body, {
    flowName: ctx.flowName,
    apiArity: ctx.apiArity,
    declaredSymbols: loopSymbols,
    loopStack: [...ctx.loopStack, loopContext],
  });

  if (loopContext.ordered !== undefined && loopContext.parallel === undefined) {
    semanticError(
      `SemanticError: 'for' loop in flow '${ctx.flowName}' has 'ordered' option without 'parallel' option.`,
    );
  }

  if (isExpression && !loopContext.hasYield) {
    semanticError(
      `SemanticError: 'for' expression in flow '${ctx.flowName}' must contain at least one 'yield' statement.`,
    );
  }
}

function validateLoopExpression(
  loopNode: LoopExpressionNode,
  ctx: ValidationContext,
): void {
  validateExpression(loopNode.maxRounds, ctx);

  if (loopNode.maxRounds.type === "Literal") {
    const value = loopNode.maxRounds.value;
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value <= 0
    ) {
      semanticError(
        `SemanticError: 'max_rounds' in flow '${ctx.flowName}' must be a positive integer.`,
      );
    }
  }

  const loopContext: LoopContext = {
    kind: "bounded",
    isExpression: false,
    hasYield: false,
  };

  validateStatements(loopNode.body, {
    flowName: ctx.flowName,
    apiArity: ctx.apiArity,
    declaredSymbols: new Map(ctx.declaredSymbols),
    loopStack: [...ctx.loopStack, loopContext],
  });
}

function validateStatements(
  statements: StatementNode[],
  ctx: ValidationContext,
): void {
  for (const stmt of statements) {
    switch (stmt.type) {
      case "LetStatement": {
        validateExpression(stmt.value, ctx);
        if (typeof stmt.name === "string") {
          ctx.declaredSymbols.set(stmt.name, "Variable");
        } else {
          for (const name of stmt.name) {
            ctx.declaredSymbols.set(name, "Variable");
          }
        }
        break;
      }
      case "ExpressionStatement":
        validateExpression(stmt.expression, ctx);
        break;
      case "ReturnStatement":
        if (stmt.value) validateExpression(stmt.value, ctx);
        break;
      case "ForStatement":
        validateForLoop(stmt, false, ctx);
        break;

      case "YieldStatement": {
        const currentLoop = ctx.loopStack[ctx.loopStack.length - 1];
        if (!currentLoop || !currentLoop.isExpression) {
          semanticError(
            `SemanticError: 'yield' in flow '${ctx.flowName}' can only be used inside a 'for' expression (e.g. 'let x = for ...').`,
          );
        }
        currentLoop.hasYield = true;
        currentLoop.yieldCount = (currentLoop.yieldCount || 0) + 1;

        if (currentLoop.yieldCount > 1) {
          semanticError(
            `SemanticError: 'for' expression in flow '${ctx.flowName}' can only contain one 'yield' statement.`,
          );
        }

        validateExpression(stmt.value, ctx);
        break;
      }

      case "BreakStatement":
        if (ctx.loopStack.length === 0) {
          semanticError(
            `SemanticError: 'break' in flow '${ctx.flowName}' can only be used inside a 'for' loop.`,
          );
        }
        const currentLoop = ctx.loopStack[ctx.loopStack.length - 1];
        if (currentLoop?.kind === "bounded") {
          semanticError(
            `SemanticError: 'break' cannot leave a bounded 'loop' in flow '${ctx.flowName}'. Use 'stop \"reason\"' instead.`,
          );
        }
        if (currentLoop?.parallel !== undefined) {
          semanticError(
            `SemanticError: 'break' is not allowed inside a parallel 'for' loop in flow '${ctx.flowName}'.`,
          );
        }
        break;
      case "StopStatement": {
        const nearestLoop = ctx.loopStack[ctx.loopStack.length - 1];
        if (!nearestLoop || nearestLoop.kind !== "bounded") {
          semanticError(
            `SemanticError: 'stop' in flow '${ctx.flowName}' can only be used directly inside a bounded 'loop'.`,
          );
        }
        validateExpression(stmt.reason, ctx);
        if (stmt.value) validateExpression(stmt.value, ctx);
        break;
      }
      case "ContinueStatement":
        if (ctx.loopStack.length === 0) {
          semanticError(
            `SemanticError: 'continue' in flow '${ctx.flowName}' can only be used inside a 'for' loop.`,
          );
        }
        break;
      case "IfStatement":
        validateExpression(stmt.condition, ctx);
        validateStatements(stmt.thenBranch, {
          flowName: ctx.flowName,
          apiArity: ctx.apiArity,
          declaredSymbols: ctx.declaredSymbols,
          loopStack: ctx.loopStack,
        });
        if (stmt.elseBranch) {
          validateStatements(stmt.elseBranch, {
            flowName: ctx.flowName,
            apiArity: ctx.apiArity,
            declaredSymbols: ctx.declaredSymbols,
            loopStack: ctx.loopStack,
          });
        }
        break;
    }
  }
}

function validateExpression(
  expr: ExpressionNode,
  ctx: ValidationContext,
): void {
  switch (expr.type) {
    case "CallExpression": {
      if (expr.callee.type === "Identifier" && expr.callee.name === "file") {
        if (expr.arguments.length !== 1) {
          semanticError(
            `SemanticError: Builtin 'file' in flow '${ctx.flowName}' expects 1 argument (path), got ${expr.arguments.length}.`,
          );
        }
        const pathArg = expr.arguments[0];
        if (pathArg?.type === "Literal") {
          if (typeof pathArg.value !== "string" || pathArg.value.trim() === "") {
            semanticError(
              `SemanticError: Builtin 'file' in flow '${ctx.flowName}' expects a non-empty relative path.`,
            );
          }
        }
      }
      if (expr.callee.type === "Identifier" && expr.callee.name === "chunk") {
        if (expr.arguments.length !== 2) {
          semanticError(
            `SemanticError: Builtin 'chunk' in flow '${ctx.flowName}' expects 2 arguments (text, maxChars), got ${expr.arguments.length}.`,
          );
        }
        const maxCharsArg = expr.arguments[1];
        if (maxCharsArg?.type === "Literal") {
          if (
            typeof maxCharsArg.value !== "number" ||
            !Number.isInteger(maxCharsArg.value) ||
            maxCharsArg.value <= 0
          ) {
            semanticError(
              `SemanticError: Builtin 'chunk' in flow '${ctx.flowName}' expects a positive integer for 'maxChars'.`,
            );
          }
        }
      }
      validateExpression(expr.callee, ctx);
      for (const arg of expr.arguments) validateExpression(arg, ctx);
      break;
    }
    case "ArrayExpression":
      for (const el of expr.elements) validateExpression(el, ctx);
      break;

    case "BinaryExpression":
      validateExpression(expr.left, ctx);
      validateExpression(expr.right, ctx);
      break;
    case "UnaryExpression":
      validateExpression(expr.argument, ctx);
      break;
    case "MemberExpression":
      validateExpression(expr.object, ctx);
      break;
    case "TemplateLiteral":
      for (const sub of expr.expressions) validateExpression(sub, ctx);
      break;

    case "UseExpression":
      validateExpression(expr.inputPrompt, ctx);
      break;

    case "CheckExpression": {
      if (ctx.declaredSymbols.get(expr.checkName) !== "Check") {
        semanticError(
          `SemanticError: Flow '${ctx.flowName}' references an undeclared check '${expr.checkName}'.`,
        );
      }
      break;
    }

    case "ApiCallExpression": {
      const expected = ctx.apiArity.get(expr.apiName);
      if (expected === undefined) {
        semanticError(`SemanticError: Flow '${ctx.flowName}' calls an undeclared api '${expr.apiName}'.`);
      }
      if (expr.arguments.length !== expected) {
        semanticError(`SemanticError: Flow '${ctx.flowName}' calls '${expr.apiName}' with ${expr.arguments.length} argument(s); it takes ${expected}.`);
      }
      for (const arg of expr.arguments) validateExpression(arg, ctx);
      break;
    }

    case "ApproveExpression":
      validateExpression(expr.value, ctx);
      break;

    case "ForStatement":
      validateForLoop(expr, true, ctx);
      break;

    case "LoopExpression":
      validateLoopExpression(expr, ctx);
      break;
  }
}

/** Resolves an agent's `capabilities` list against the declared instances. */
function validateAgentCapabilities(
  agent: AgentNode,
  capabilities: Map<string, CapabilityNode>,
): void {
  const prop = agent.properties.find((item) => item.name === "capabilities");
  const kinds = new Set<string>();
  let vcs: CapabilityNode | undefined;

  if (prop?.value.type === "CapabilityList") {
    for (const name of prop.value.value) {
      const capability = capabilities.get(name);
      if (!capability) {
        semanticError(
          `SemanticError: Agent '${agent.name}' references an undeclared capability '${name}'.`,
        );
      }
      if (kinds.has(capability.kind)) {
        semanticError(
          `SemanticError: Agent '${agent.name}' declares more than one '${capability.kind}' capability.`,
        );
      }
      kinds.add(capability.kind);
      if (capability.kind === CapabilityKind.VCS) vcs = capability;
    }
  }

  const permissions = agent.properties.find(
    (item) => item.name === "permissions",
  );
  const allowWrites =
    permissions?.value.type === "PermissionsBlock" &&
    permissions.value.value.allowWrites === true;

  if (allowWrites && vcsMode(vcs) !== VcsMode.WORKTREE) {
    semanticError(
      `SemanticError: Agent '${agent.name}' has 'allow_writes: true' but no 'vcs' capability with 'mode: worktree'. Writes need a disposable worktree.`,
    );
  }
}

/** Reads the effective `mode` of a `vcs` capability. */
function vcsMode(capability: CapabilityNode | undefined): string {
  if (!capability) return VcsMode.IN_PLACE;
  const mode = capability.properties.find(
    (property) => property.name === "mode",
  );
  return mode ? String(mode.value.value) : VcsMode.IN_PLACE;
}

/** Validates the parts of `vcs` that depend on more than one property. */
function validateVcsCapability(capability: CapabilityNode): void {
  const props = new Map(
    capability.properties.map((property) => [property.name, property]),
  );
  const mode = vcsMode(capability);
  const publish = props.has("publish")
    ? String(props.get("publish")?.value.value)
    : VcsPublish.NONE;

  if (String(props.get("provider")?.value.value) === "directory") {
    if (!props.has("share")) {
      semanticError(`SemanticError: 'provider: directory' in vcs '${capability.name}' requires 'share: run'.`);
    }
    // there is no commit to start from, and the copy is always made where temporary files go
    for (const other of ["base", "root"]) {
      if (props.has(other)) {
        semanticError(`SemanticError: '${other}' in vcs '${capability.name}' cannot be used with 'provider: directory'.`);
      }
    }
  }

  if (props.has("share")) {
    if (mode !== VcsMode.WORKTREE) {
      semanticError(`SemanticError: 'share' in vcs '${capability.name}' requires 'mode: worktree'.`);
    }
    // the shared copy is the run's result: it is always kept, and publishing it is not supported yet
    for (const other of ["keep", "publish"]) {
      if (props.has(other)) {
        semanticError(`SemanticError: '${other}' in vcs '${capability.name}' cannot be used with 'share: run'.`);
      }
    }
  }

  if (mode !== VcsMode.WORKTREE) {
    if (props.has("root")) {
      semanticError(
        `SemanticError: 'root' in vcs '${capability.name}' only applies to 'mode: worktree'.`,
      );
    }
    if (props.has("base")) {
      semanticError(
        `SemanticError: 'base' in vcs '${capability.name}' only applies to 'mode: worktree'.`,
      );
    }
    if (props.has("keep")) {
      semanticError(
        `SemanticError: 'keep' in vcs '${capability.name}' requires 'mode: worktree'.`,
      );
    }
  }

  if (props.has("draft") && publish !== VcsPublish.PR) {
    semanticError(
      `SemanticError: 'draft' in vcs '${capability.name}' requires 'publish: pr'.`,
    );
  }

  if (publish !== VcsPublish.NONE && mode !== VcsMode.WORKTREE) {
    semanticError(
      `SemanticError: 'publish: ${publish}' in vcs '${capability.name}' requires 'mode: worktree'.`,
    );
  }
}

export function validateProgram(program: ProgramNode): void {
  const declaredSymbols = new Map<string, string>([
    ["chunk", "Builtin"],
    ["file", "Builtin"],
  ]);

  const providers = new Set<string>();
  const usedProviders = new Set<string>();
  const agents: AgentNode[] = [];
  const flows: FlowNode[] = [];
  const schemasNames = new Set<string>();
  const schemas: SchemaNode[] = [];
  const capabilities = new Map<string, CapabilityNode>();
  const apis: ApiNode[] = [];

  for (const node of program.body) {
    const kind = node.type.replace("Declaration", "");
    if (declaredSymbols.has(node.name)) {
      const existingKind = declaredSymbols.get(node.name);
      semanticError(
        `SemanticError: Duplicate identifier '${node.name}'. Already declared as ${existingKind}.`,
      );
    }
    declaredSymbols.set(node.name, kind);

    if (node.type === "ProviderDeclaration") providers.add(node.name);
    if (node.type === "AgentDeclaration") agents.push(node);
    if (node.type === "FlowDeclaration") flows.push(node);
    if (node.type === "ApiDeclaration") apis.push(node);
    if (node.type === "CapabilityDeclaration") {
      capabilities.set(node.name, node);
    }
    if (node.type === "SchemaDeclaration") {
      schemasNames.add(node.name);
      schemas.push(node);
    }
  }

  for (const capability of capabilities.values()) {
    if (capability.kind === CapabilityKind.SANDBOX) {
      semanticError(
        `SemanticError: Sandbox capability '${capability.name}' is not implemented yet.`,
      );
    }
    if (capability.kind === CapabilityKind.VCS) {
      validateVcsCapability(capability);
    }
  }

  for (const agent of agents) {
    validateAgentCapabilities(agent, capabilities);
  }
  validateFallbacks(agents);

  for (const agent of agents) {
    const providerProp = agent.properties.find(
      (prop) => prop.name === "provider",
    );
    if (!providerProp) continue;

    const providerName = String(providerProp.value.value);
    if (!providers.has(providerName)) {
      semanticError(
        `SemanticError: Agent '${agent.name}' references an undeclared provider '${providerName}'.`,
      );
    }
    usedProviders.add(providerName);
  }

  for (const schema of schemas) {
    for (const field of schema.fields) {
      validateTypeAnnotation(
        field.fieldType,
        schemasNames,
        `Schema '${schema.name}' field '${field.name}'`,
      );
    }
  }
  for (const api of apis) {
    for (const param of api.params) {
      validateTypeAnnotation(param.type, schemasNames, `Api '${api.name}' parameter '${param.name}'`);
    }
    validateApi(api, schemasNames);
  }
  const apiArity = new Map(apis.map((api) => [api.name, api.params.length]));

  for (const flow of flows) {
    const flowSymbols = new Map(declaredSymbols);
    for (const param of flow.params) {
      validateTypeAnnotation(
        param.type,
        schemasNames,
        `Flow '${flow.name}' parameter '${param.name}'`,
      );
      flowSymbols.set(param.name, "Parameter");
    }
    validateStatements(flow.body, {
      flowName: flow.name,
      declaredSymbols: flowSymbols,
      apiArity,
      loopStack: [],
    });
  }

  for (const provider of providers) {
    if (!usedProviders.has(provider)) {
      semanticError(
        `SemanticError: Provider '${provider}' declared but not used by any agent.`,
      );
    }
  }
}

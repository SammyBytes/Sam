import type { SourcePosition, SourceSpan } from "@sam-lang/diagnostics";

/** Kinds of top-level declarations tracked by the semantic model. */
export type DeclarationKind =
  | "mcp"
  | "schema"
  | "provider"
  | "agent"
  | "flow"
  | "check"
  | "capability"
  | "api"
  | "store";

/** Kinds of names declared inside a declaration. */
export type MemberKind = "field" | "property" | "parameter";

/** Kinds of lexical scopes. */
export type ScopeKind = "module" | "flow" | "loop" | "for";

/** Kinds of local names bound by a scope. */
export type BindingKind = "parameter" | "let" | "iterator";

/** Kinds of names that refer to another declaration or binding. */
export type ReferenceKind =
  | "agent"
  | "check"
  | "api"
  | "schema"
  | "provider"
  | "capability"
  | "variable";

/** A best-effort type attached to a declaration, member or binding. */
export interface TypeRef {
  kind:
    | "primitive"
    | "schema"
    | "enum"
    | "array"
    | "check-result"
    | "unknown";
  /** Primitive, schema or unknown name. */
  name?: string;
  /** Enum members, when `kind === "enum"`. */
  values?: readonly string[];
  /** Element type, when `kind === "array"`. */
  elementType?: TypeRef;
  /** Declaration id of the schema, when `kind === "schema"`. */
  declarationId?: string;
}

/** A field, property or parameter declared inside a top-level declaration. */
export interface MemberSymbol {
  name: string;
  kind: MemberKind;
  type?: TypeRef;
  /** Source range of the member, including its value or type. */
  span?: SourceSpan;
}

/** A top-level declaration. */
export interface DeclarationSymbol {
  /** Stable id: `<kind>:<name>`. */
  id: string;
  kind: DeclarationKind;
  name: string;
  /** Full declaration range. */
  span?: SourceSpan;
  /** Range of the declaration name. */
  nameSpan?: SourceSpan;
  /** Members of the declaration, in source order. */
  members: MemberSymbol[];
}

/** A name bound inside a flow. */
export interface BindingSymbol {
  /** Stable id, unique per binding site. */
  id: string;
  name: string;
  kind: BindingKind;
  /** Range of the bound name. */
  nameSpan?: SourceSpan;
  /** Best-effort type inferred from the initializer. */
  type?: TypeRef;
}

/** A lexical scope. */
export interface Scope {
  id: string;
  kind: ScopeKind;
  /** Range covered by the scope. */
  range?: SourceSpan;
  /** Parent scope id; absent for the module scope. */
  parentId?: string;
  /** Names visible in this scope. */
  bindings: BindingSymbol[];
}

/** A name usage that points at a declaration or binding. */
export interface Reference {
  name: string;
  kind: ReferenceKind;
  /** Range of the reference itself. */
  span: SourceSpan;
  /** Declaration or binding id; absent when resolution failed. */
  targetId?: string;
}

/** Shared semantic model built from a parsed program. */
export interface SemanticModel {
  declarations: DeclarationSymbol[];
  scopes: Scope[];
  references: Reference[];
}

/** Returns `true` when `span` contains `position` (end exclusive). */
export function spanContains(span: SourceSpan, position: SourcePosition): boolean {
  return (
    comparePositions(span.start, position) <= 0 &&
    comparePositions(position, span.end) < 0
  );
}

/** Compares two 1-based positions lexicographically. */
export function comparePositions(
  left: SourcePosition,
  right: SourcePosition,
): number {
  if (left.line !== right.line) return left.line - right.line;
  return left.column - right.column;
}

/** Returns the declaration with `id`, if any. */
export function declarationById(
  model: SemanticModel,
  id: string,
): DeclarationSymbol | undefined {
  return model.declarations.find((declaration) => declaration.id === id);
}

/** Returns the binding with `id`, if any. */
export function bindingById(
  model: SemanticModel,
  id: string,
): { scope: Scope; binding: BindingSymbol } | undefined {
  for (const scope of model.scopes) {
    const binding = scope.bindings.find((candidate) => candidate.id === id);
    if (binding) return { scope, binding };
  }
  return undefined;
}

/** Returns the declaration whose name contains `position`. */
export function declarationAt(
  model: SemanticModel,
  position: SourcePosition,
): DeclarationSymbol | undefined {
  return model.declarations.find(
    (declaration) =>
      declaration.nameSpan !== undefined &&
      spanContains(declaration.nameSpan, position),
  );
}

/** Returns the binding whose name contains `position`. */
export function bindingAt(
  model: SemanticModel,
  position: SourcePosition,
): { scope: Scope; binding: BindingSymbol } | undefined {
  for (const scope of model.scopes) {
    for (const binding of scope.bindings) {
      if (binding.nameSpan && spanContains(binding.nameSpan, position)) {
        return { scope, binding };
      }
    }
  }
  return undefined;
}

/** Returns the reference whose range contains `position`. */
export function referenceAt(
  model: SemanticModel,
  position: SourcePosition,
): Reference | undefined {
  return model.references.find((reference) =>
    spanContains(reference.span, position),
  );
}

/** Returns the innermost scope whose range contains `position`. */
export function scopeAt(
  model: SemanticModel,
  position: SourcePosition,
): Scope | undefined {
  let found: Scope | undefined;
  for (const scope of model.scopes) {
    if (!scope.range || !spanContains(scope.range, position)) continue;
    found = scope;
  }
  return found;
}

/**
 * Returns the names visible at `position`, innermost binding first.
 *
 * @remarks
 * When a name is declared more than once, the innermost declaration wins.
 * Bindings whose declaration starts after `position` are skipped, so a `let`
 * is only suggested after its declaration.
 */
export function visibleBindingsAt(
  model: SemanticModel,
  position: SourcePosition,
): BindingSymbol[] {
  const byName = new Map<string, BindingSymbol>();
  let scope = scopeAt(model, position);
  while (scope) {
    for (const binding of scope.bindings) {
      if (
        binding.nameSpan &&
        comparePositions(binding.nameSpan.start, position) > 0
      ) {
        continue;
      }
      if (!byName.has(binding.name)) byName.set(binding.name, binding);
    }
    scope = scope.parentId
      ? model.scopes.find((candidate) => candidate.id === scope!.parentId)
      : undefined;
  }
  return [...byName.values()];
}

/** Returns every reference that points at `targetId`. */
export function referencesTo(
  model: SemanticModel,
  targetId: string,
): Reference[] {
  return model.references.filter(
    (reference) => reference.targetId === targetId,
  );
}

/** Returns the schema type names declared in the program. */
export function schemaNames(model: SemanticModel): string[] {
  return model.declarations
    .filter((declaration) => declaration.kind === "schema")
    .map((declaration) => declaration.name);
}

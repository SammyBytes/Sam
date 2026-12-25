export {
  bindingAt,
  bindingById,
  comparePositions,
  declarationAt,
  declarationById,
  referenceAt,
  referencesTo,
  schemaNames,
  scopeAt,
  spanContains,
  visibleBindingsAt,
} from "./model";
export type {
  BindingKind,
  BindingSymbol,
  DeclarationKind,
  DeclarationSymbol,
  MemberKind,
  MemberSymbol,
  Reference,
  ReferenceKind,
  Scope,
  ScopeKind,
  SemanticModel,
  TypeRef,
} from "./model";
export { buildSemanticModel } from "./builder";

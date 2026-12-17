import type { SourcePosition, SourceSpan } from "@sam-lang/diagnostics";
import {
  bindingById,
  bindingAt,
  declarationAt,
  declarationById,
  referenceAt,
  referencesTo,
  type BindingSymbol,
  type DeclarationSymbol,
  type SemanticModel,
} from "@sam-lang/compiler";
import { spanToRange } from "./convert";
import type {
  Location,
  Position,
  PrepareRenameResult,
  WorkspaceEdit,
} from "./protocol";

/** A declaration or local binding resolved from the cursor position. */
export interface ResolvedSymbol {
  id: string;
  name: string;
  nameSpan?: SourceSpan;
  declaration?: DeclarationSymbol;
  binding?: BindingSymbol;
}

/** Converts an LSP position to the compiler's 1-based positions. */
export function toSourcePosition(position: Position): SourcePosition {
  return { line: position.line + 1, column: position.character + 1 };
}

/** Returns the symbol under `position`, if it resolves to a target. */
export function symbolAt(
  model: SemanticModel,
  position: Position,
): ResolvedSymbol | undefined {
  const sourcePosition = toSourcePosition(position);
  const reference = referenceAt(model, sourcePosition);
  if (reference?.targetId) {
    const declaration = declarationById(model, reference.targetId);
    if (declaration) {
      return {
        id: declaration.id,
        name: declaration.name,
        ...(declaration.nameSpan ? { nameSpan: declaration.nameSpan } : {}),
        declaration,
      };
    }
    const found = bindingById(model, reference.targetId);
    if (found) {
      return {
        id: found.binding.id,
        name: found.binding.name,
        ...(found.binding.nameSpan
          ? { nameSpan: found.binding.nameSpan }
          : {}),
        binding: found.binding,
      };
    }
  }

  const declaration = declarationAt(model, sourcePosition);
  if (declaration) {
    return {
      id: declaration.id,
      name: declaration.name,
      ...(declaration.nameSpan ? { nameSpan: declaration.nameSpan } : {}),
      declaration,
    };
  }

  const found = bindingAt(model, sourcePosition);
  if (found) {
    return {
      id: found.binding.id,
      name: found.binding.name,
      ...(found.binding.nameSpan ? { nameSpan: found.binding.nameSpan } : {}),
      binding: found.binding,
    };
  }

  return undefined;
}

/** Returns the definition location for the symbol under `position`. */
export function definitionAt(
  model: SemanticModel,
  uri: string,
  position: Position,
): Location | null {
  const symbol = symbolAt(model, position);
  if (!symbol?.nameSpan) return null;
  return { uri, range: spanToRange(symbol.nameSpan) };
}

/** Returns every reference to the symbol under `position`. */
export function referencesAt(
  model: SemanticModel,
  uri: string,
  position: Position,
  includeDeclaration = true,
): Location[] {
  const symbol = symbolAt(model, position);
  if (!symbol) return [];

  const spans: SourceSpan[] = referencesTo(model, symbol.id).map(
    (reference) => reference.span,
  );
  if (includeDeclaration && symbol.nameSpan) spans.unshift(symbol.nameSpan);

  return spans.map((span) => ({ uri, range: spanToRange(span) }));
}

/** Builds a rename edit for the symbol under `position`. */
export function renameAt(
  model: SemanticModel,
  uri: string,
  position: Position,
  newName: string,
): WorkspaceEdit | null {
  const symbol = symbolAt(model, position);
  if (!symbol) return null;

  const spans: SourceSpan[] = referencesTo(model, symbol.id).map(
    (reference) => reference.span,
  );
  if (symbol.nameSpan) spans.unshift(symbol.nameSpan);

  return {
    changes: {
      [uri]: spans.map((span) => ({
        range: spanToRange(span),
        newText: newName,
      })),
    },
  };
}

/** Returns the range a client should use to start a rename. */
export function prepareRenameAt(
  model: SemanticModel,
  position: Position,
): PrepareRenameResult | null {
  const symbol = symbolAt(model, position);
  const reference = referenceAt(model, toSourcePosition(position));
  const span = reference?.span ?? symbol?.nameSpan;
  if (!symbol || !span) return null;
  return {
    range: spanToRange(span),
    placeholder: symbol.name,
  };
}

/** Returns `true` when `name` is a valid Sam identifier. */
export function isValidIdentifier(name: string): boolean {
  return /^[A-Za-z_]\w*$/.test(name);
}

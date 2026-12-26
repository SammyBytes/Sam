/** Values, types and editions used across the tree. */

import type { SourceSpan } from "@sam-lang/diagnostics";

export type CommonTypes =
  | { type: "Identifier"; value: string } // e.g., "string", "number", "boolean"
  | { type: "StringLiteral"; value: string } // e.g., "string"
  | { type: "NumberLiteral"; value: number } // e.g., 42
  | { type: "BooleanLiteral"; value: boolean } // e.g., true
  | { type: "EnvLiteral"; value: string };

export type TypeAnnotation =
  | { kind: "BaseType"; name: string; span?: SourceSpan }
  | { kind: "ArrayType"; elementType: TypeAnnotation; span?: SourceSpan }
  | { kind: "EnumType"; values: string[]; span?: SourceSpan };

export const SUPPORTED_EDITIONS = ["2026", "2027"] as const;

export type SamEdition = (typeof SUPPORTED_EDITIONS)[number]; // The edition of the Sam language, e.g., "2026"

/** From `2027`, an agent has no commands and no web unless its `permissions` grant them. */
export const deniesByDefault = (edition: SamEdition): boolean => edition !== "2026";

export const DEFAULT_EDITION: SamEdition = "2026"; // The default edition of the Sam language

//-------------
// Type Annotations for AST Nodes (v0.7.0)
//-------------

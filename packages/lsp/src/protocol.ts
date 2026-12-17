/** JSON-RPC 2.0 and LSP wire types used by the server. */

export type RequestId = number | string;

/** A JSON-RPC request, which expects a response with the same id. */
export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: RequestId;
  method: string;
  params?: unknown;
}

/** A JSON-RPC notification, which expects no response. */
export interface JsonRpcNotification {
  jsonrpc: "2.0";
  method: string;
  params?: unknown;
}

/** A successful JSON-RPC response. */
export interface JsonRpcSuccessResponse {
  jsonrpc: "2.0";
  id: RequestId;
  result: unknown;
}

/** A JSON-RPC error response. */
export interface JsonRpcErrorResponse {
  jsonrpc: "2.0";
  id: RequestId | null;
  error: JsonRpcError;
}

/** The error object inside a JSON-RPC error response. */
export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

/** Any message the server sends. */
export type JsonRpcOutgoing =
  | JsonRpcSuccessResponse
  | JsonRpcErrorResponse
  | JsonRpcNotification;

/** Any message the server receives. */
export type JsonRpcIncoming =
  | JsonRpcRequest
  | JsonRpcNotification
  | JsonRpcResponse;

/** A client response to a server-initiated request; the server sends none. */
export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: RequestId | null;
  result?: unknown;
  error?: JsonRpcError;
}

/** Standard JSON-RPC and LSP error codes used by the server. */
export const ErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
} as const;

/** A zero-based position in a document, in UTF-16 code units. */
export interface Position {
  line: number;
  character: number;
}

/** A half-open range in a document. */
export interface Range {
  start: Position;
  end: Position;
}

/** LSP diagnostic severities. */
export const LspDiagnosticSeverity = {
  Error: 1,
  Warning: 2,
  Information: 3,
  Hint: 4,
} as const;

/** A diagnostic sent via `textDocument/publishDiagnostics`. */
export interface LspDiagnostic {
  range: Range;
  severity: number;
  code: string;
  source: string;
  message: string;
}

/** LSP symbol kinds used by `documentSymbol`. */
export const SymbolKind = {
  Class: 5,
  Property: 7,
  Field: 8,
  Function: 12,
  Object: 19,
  Struct: 23,
} as const;

/** A symbol returned by `textDocument/documentSymbol`. */
export interface DocumentSymbol {
  name: string;
  detail?: string;
  kind: number;
  range: Range;
  selectionRange: Range;
  children?: DocumentSymbol[];
}

/** Markup content for hover results. */
export interface MarkupContent {
  kind: "markdown" | "plaintext";
  value: string;
}

/** A hover result. */
export interface Hover {
  contents: MarkupContent;
  range?: Range;
}

/** A full-document text edit. */
export interface TextEdit {
  range: Range;
  newText: string;
}

/** A location inside a document. */
export interface Location {
  uri: string;
  range: Range;
}

/** A set of edits keyed by document URI. */
export interface WorkspaceEdit {
  changes: Record<string, TextEdit[]>;
}

/** Parameters for `textDocument/references`. */
export interface ReferenceParams extends TextDocumentPositionParams {
  context?: { includeDeclaration?: boolean };
}

/** Parameters for `textDocument/rename`. */
export interface RenameParams extends TextDocumentPositionParams {
  newName: string;
}

/** Result of `textDocument/prepareRename`. */
export interface PrepareRenameResult {
  range: Range;
  placeholder: string;
}

/** LSP completion item kinds used by the server. */
export const CompletionItemKind = {
  Method: 2,
  Function: 3,
  Field: 5,
  Variable: 6,
  Class: 7,
  Module: 9,
  Property: 10,
  Value: 12,
  Enum: 13,
  Keyword: 14,
  Reference: 18,
  EnumMember: 20,
  Struct: 22,
} as const;

/** One completion suggestion. */
export interface CompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: MarkupContent | string;
  sortText?: string;
  filterText?: string;
  insertText?: string;
  textEdit?: TextEdit;
}

/** A list of completion suggestions. */
export interface CompletionList {
  isIncomplete: boolean;
  items: CompletionItem[];
}

/** Parameters for `textDocument/completion`. */
export interface CompletionParams extends TextDocumentPositionParams {
  context?: unknown;
}

/** Parameters shared by text-document requests. */
export interface TextDocumentIdentifier {
  uri: string;
}

/** Parameters for position-based requests. */
export interface TextDocumentPositionParams {
  textDocument: TextDocumentIdentifier;
  position: Position;
}

/** Parameters for `textDocument/documentSymbol`. */
export interface DocumentSymbolParams {
  textDocument: TextDocumentIdentifier;
}

/** Parameters for `textDocument/formatting`. */
export interface DocumentFormattingParams {
  textDocument: TextDocumentIdentifier;
  options?: unknown;
}

/** Parameters for `textDocument/didOpen`. */
export interface DidOpenTextDocumentParams {
  textDocument: {
    uri: string;
    languageId?: string;
    version?: number;
    text: string;
  };
}

/** One change in `textDocument/didChange`. */
export interface TextDocumentContentChangeEvent {
  text: string;
  range?: Range;
}

/** Parameters for `textDocument/didChange`. */
export interface DidChangeTextDocumentParams {
  textDocument: {
    uri: string;
    version?: number;
  };
  contentChanges: TextDocumentContentChangeEvent[];
}

/** Parameters for `textDocument/didClose`. */
export interface DidCloseTextDocumentParams {
  textDocument: TextDocumentIdentifier;
}

/** Parameters for `textDocument/publishDiagnostics`. */
export interface PublishDiagnosticsParams {
  uri: string;
  version?: number;
  diagnostics: LspDiagnostic[];
}

import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CheckConfigError,
  analyzeSource,
  type AnalyzeSourceOptions,
} from "@sam-lang/analysis";
import {
  Parser,
  buildSemanticModel,
  isUiFile,
  tokenize,
  type ProgramNode,
} from "@sam-lang/compiler";
import { isDiagnosticError, type Diagnostic } from "@sam-lang/diagnostics";
import { formatSource } from "@sam-lang/formatter";
import {
  diagnosticToLsp,
  fullDocumentRange,
} from "./convert";
import {
  ErrorCode,
  type CompletionList,
  type DocumentSymbol,
  type Hover,
  type JsonRpcNotification,
  type JsonRpcOutgoing,
  type JsonRpcRequest,
  type Location,
  type Position,
  type PrepareRenameResult,
  type PublishDiagnosticsParams,
  type TextEdit,
  type WorkspaceEdit,
} from "./protocol";
import { documentSymbols, semanticHoverAt } from "./symbols";
import { completionAt } from "./completion";
import {
  definitionAt,
  isValidIdentifier,
  prepareRenameAt,
  referencesAt,
  renameAt,
} from "./navigation";

/** Host callbacks for one server instance. */
export interface LanguageServerHost {
  /** Sends one framed-direction message to the client. */
  send(message: JsonRpcOutgoing): void;
  /** Receives internal errors that have no JSON-RPC response. */
  log?(message: string): void;
}

interface OpenDocument {
  uri: string;
  text: string;
  version?: number;
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

/**
 * The Sam language server.
 *
 * @remarks
 * The server is transport-agnostic: callers feed JSON-RPC messages to
 * {@link handleMessage} and receive outgoing messages through the host. It
 * keeps one open document per URI with full-document synchronization and
 * publishes diagnostics through `@sam-lang/analysis`, the same pipeline used
 * by `sam check`.
 */
export class LanguageServer {
  private readonly documents = new Map<string, OpenDocument>();
  private readonly analysisGeneration = new Map<string, number>();
  private shutdownRequested = false;
  private exited = false;
  private exitStatus: number | undefined;

  constructor(private readonly host: LanguageServerHost) {}

  /** `true` once the client sent the `exit` notification. */
  get isExited(): boolean {
    return this.exited;
  }

  /** Process exit code once exited, or `undefined` before `exit`. */
  get exitCode(): number | undefined {
    return this.exitStatus;
  }

  /** `true` after a `shutdown` request was handled. */
  get shutdownReceived(): boolean {
    return this.shutdownRequested;
  }

  /**
   * Handles one incoming JSON-RPC message.
   *
   * @remarks
   * Requests produce exactly one response through the host. Notifications
   * produce no response; `didOpen`, `didChange` and `didClose` publish
   * diagnostics. Awaiting this method guarantees the resulting response or
   * diagnostics have been handed to the host.
   */
  async handleMessage(raw: unknown): Promise<void> {
    if (this.exited) return;
    if (!isRecord(raw)) {
      this.sendError(null, ErrorCode.InvalidRequest, "Invalid Request");
      return;
    }
    const method = raw.method;
    if (typeof method !== "string") {
      // A client response to a server-initiated request: the server sends none.
      if ("result" in raw || "error" in raw) return;
      const id = validRequestId(raw.id);
      this.sendError(id ?? null, ErrorCode.InvalidRequest, "Invalid Request");
      return;
    }

    const message = raw as Partial<JsonRpcRequest & JsonRpcNotification>;
    if (message.jsonrpc !== "2.0") {
      const id = validRequestId(raw.id);
      this.sendError(id ?? null, ErrorCode.InvalidRequest, "Invalid Request");
      return;
    }

    const id = validRequestId(raw.id);
    const isRequest = id !== undefined;

    if (this.shutdownRequested && method !== "exit") {
      if (isRequest) {
        this.sendError(id, ErrorCode.InvalidRequest, "Server is shutting down");
      }
      return;
    }

    try {
      if (isRequest) {
        const result = await this.handleRequest(method, raw.params);
        this.host.send({ jsonrpc: "2.0", id, result });
      } else {
        await this.handleNotification(method, raw.params);
      }
    } catch (error) {
      if (isRequest) {
        if (error instanceof RpcError) {
          this.sendError(id, error.code, error.message);
        } else {
          const text = errorMessage(error);
          this.host.log?.(`Internal error in ${method}: ${text}`);
          this.sendError(id, ErrorCode.InternalError, text);
        }
      } else {
        this.host.log?.(`Error handling ${method}: ${errorMessage(error)}`);
      }
    }
  }

  private sendError(
    id: string | number | null,
    code: number,
    message: string,
  ): void {
    this.host.send({ jsonrpc: "2.0", id, error: { code, message } });
  }

  private async handleRequest(
    method: string,
    params: unknown,
  ): Promise<unknown> {
    switch (method) {
      case "initialize":
        return {
          capabilities: {
            positionEncoding: "utf-16",
            textDocumentSync: 1,
            documentSymbolProvider: true,
            hoverProvider: true,
            documentFormattingProvider: true,
            definitionProvider: true,
            referencesProvider: true,
            renameProvider: { prepareProvider: true },
            completionProvider: {
              triggerCharacters: [":", "[", '"', "<"],
              resolveProvider: false,
            },
          },
          serverInfo: { name: "sam-lsp" },
        };
      case "shutdown":
        this.shutdownRequested = true;
        return null;
      case "textDocument/documentSymbol":
        return this.handleDocumentSymbol(params);
      case "textDocument/hover":
        return this.handleHover(params);
      case "textDocument/definition":
        return this.handleDefinition(params);
      case "textDocument/references":
        return this.handleReferences(params);
      case "textDocument/rename":
        return this.handleRename(params);
      case "textDocument/prepareRename":
        return this.handlePrepareRename(params);
      case "textDocument/completion":
        return this.handleCompletion(params);
      case "textDocument/formatting":
        return this.handleFormatting(params);
      default:
        throw new RpcError(
          ErrorCode.MethodNotFound,
          `Method not found: ${method}`,
        );
    }
  }

  private async handleNotification(
    method: string,
    params: unknown,
  ): Promise<void> {
    switch (method) {
      case "initialized":
      case "textDocument/didSave":
      case "$/cancelRequest":
        return;
      case "exit":
        this.exited = true;
        this.exitStatus = this.shutdownRequested ? 0 : 1;
        return;
      case "textDocument/didOpen":
        await this.handleDidOpen(params);
        return;
      case "textDocument/didChange":
        await this.handleDidChange(params);
        return;
      case "textDocument/didClose":
        this.handleDidClose(params);
        return;
      default:
        return;
    }
  }

  private handleDocumentSymbol(params: unknown): DocumentSymbol[] {
    const uri = readUri(params);
    const document = this.documents.get(uri);
    if (!document) return [];
    const program = this.parseForTools(document.text);
    if (!program) return [];
    return documentSymbols(program);
  }

  private handleHover(params: unknown): Hover | null {
    const uri = readUri(params);
    const position = readPosition(params);
    const document = this.documents.get(uri);
    if (!document) return null;
    const program = this.parseForTools(document.text);
    if (!program) return null;
    return semanticHoverAt(program, buildSemanticModel(program), position);
  }

  private handleDefinition(params: unknown): Location | null {
    const uri = readUri(params);
    const position = readPosition(params);
    const document = this.documents.get(uri);
    if (!document) return null;
    const program = this.parseForTools(document.text);
    if (!program) return null;
    return definitionAt(buildSemanticModel(program), uri, position);
  }

  private handleReferences(params: unknown): Location[] {
    const uri = readUri(params);
    const position = readPosition(params);
    const document = this.documents.get(uri);
    if (!document) return [];
    const program = this.parseForTools(document.text);
    if (!program) return [];
    return referencesAt(
      buildSemanticModel(program),
      uri,
      position,
      readIncludeDeclaration(params),
    );
  }

  private handleRename(params: unknown): WorkspaceEdit | null {
    const uri = readUri(params);
    const position = readPosition(params);
    const newName = readNewName(params);
    if (!isValidIdentifier(newName)) {
      throw new RpcError(
        ErrorCode.InvalidParams,
        `Invalid identifier: ${newName}`,
      );
    }
    const document = this.documents.get(uri);
    if (!document) return null;
    const program = this.parseForTools(document.text);
    if (!program) return null;
    return renameAt(buildSemanticModel(program), uri, position, newName);
  }

  private handlePrepareRename(params: unknown): PrepareRenameResult | null {
    const uri = readUri(params);
    const position = readPosition(params);
    const document = this.documents.get(uri);
    if (!document) return null;
    const program = this.parseForTools(document.text);
    if (!program) return null;
    return prepareRenameAt(buildSemanticModel(program), position);
  }

  private handleCompletion(params: unknown): CompletionList {
    const uri = readUri(params);
    const position = readPosition(params);
    const document = this.documents.get(uri);
    if (!document) return { isIncomplete: false, items: [] };
    return completionAt(
      document.text,
      position,
      this.parseForTools(document.text),
    );
  }

  private handleFormatting(params: unknown): TextEdit[] | null {
    const uri = readUri(params);
    const document = this.documents.get(uri);
    if (!document) return null;

    let formatted: string;
    try {
      formatted = formatSource(document.text);
    } catch (error) {
      if (isDiagnosticError(error)) return null;
      throw error;
    }

    if (formatted === document.text) return [];
    return [{ range: fullDocumentRange(document.text), newText: formatted }];
  }

  private async handleDidOpen(params: unknown): Promise<void> {
    const record = requireRecord(params);
    const textDocument = requireRecord(record.textDocument);
    const uri = requireString(textDocument.uri, "textDocument.uri");
    const text = requireString(textDocument.text, "textDocument.text");
    const version =
      typeof textDocument.version === "number"
        ? textDocument.version
        : undefined;

    this.documents.set(uri, { uri, text, version });
    await this.analyzeAndPublish(uri);
  }

  private async handleDidChange(params: unknown): Promise<void> {
    const record = requireRecord(params);
    const textDocument = requireRecord(record.textDocument);
    const uri = requireString(textDocument.uri, "textDocument.uri");
    const changes = record.contentChanges;
    if (!Array.isArray(changes) || changes.length === 0) {
      throw new RpcError(
        ErrorCode.InvalidParams,
        "Missing textDocument.contentChanges",
      );
    }

    const existing = this.documents.get(uri);
    if (!existing) return;

    const lastChange = requireRecord(changes[changes.length - 1]);
    const text = requireString(lastChange.text, "contentChanges[].text");
    const version =
      typeof textDocument.version === "number"
        ? textDocument.version
        : existing.version;

    this.documents.set(uri, { uri, text, version });
    await this.analyzeAndPublish(uri);
  }

  private handleDidClose(params: unknown): void {
    const uri = readUri(params);
    this.documents.delete(uri);
    this.analysisGeneration.set(
      uri,
      (this.analysisGeneration.get(uri) ?? 0) + 1,
    );
    this.publish(uri, []);
  }

  private parseForTools(text: string): ProgramNode | null {
    try {
      return new Parser(tokenize(text)).parseOnly();
    } catch (error) {
      if (isDiagnosticError(error)) return null;
      throw error;
    }
  }

  private async analyzeAndPublish(uri: string): Promise<void> {
    const document = this.documents.get(uri);
    if (!document) return;

    const generation = (this.analysisGeneration.get(uri) ?? 0) + 1;
    this.analysisGeneration.set(uri, generation);

    let diagnostics: Diagnostic[];
    try {
      // a `.ui.sb` is a drawing, not a program: the analyzer has nothing to say about it
      diagnostics = isUiFile(uri)
        ? []
        : await analyzeSource(document.text, analysisOptionsForUri(uri));
    } catch (error) {
      if (error instanceof CheckConfigError) {
        diagnostics = [
          {
            code: "config/invalid",
            severity: "error",
            message: error.message,
          },
        ];
      } else {
        throw error;
      }
    }

    if (this.analysisGeneration.get(uri) !== generation) return;
    if (this.documents.get(uri)?.text !== document.text) return;

    this.publish(uri, diagnostics, document.version);
  }

  private publish(
    uri: string,
    diagnostics: Diagnostic[],
    version?: number,
  ): void {
    const params: PublishDiagnosticsParams = {
      uri,
      diagnostics: diagnostics.map(diagnosticToLsp),
      ...(version === undefined ? {} : { version }),
    };
    this.host.send({
      jsonrpc: "2.0",
      method: "textDocument/publishDiagnostics",
      params,
    });
  }
}

function analysisOptionsForUri(uri: string): AnalyzeSourceOptions {
  const startDir = directoryForUri(uri);
  return startDir === undefined ? {} : { startDir };
}

function directoryForUri(uri: string): string | undefined {
  if (!uri.startsWith("file:")) return undefined;
  try {
    return dirname(fileURLToPath(uri));
  } catch {
    return undefined;
  }
}

function readUri(params: unknown): string {
  const record = requireRecord(params);
  const textDocument = requireRecord(record.textDocument);
  return requireString(textDocument.uri, "textDocument.uri");
}

function readNewName(params: unknown): string {
  const record = requireRecord(params);
  return requireString(record.newName, "newName");
}

function readIncludeDeclaration(params: unknown): boolean {
  const record = requireRecord(params);
  const context = record.context;
  if (!isRecord(context)) return true;
  return context.includeDeclaration !== false;
}

function readPosition(params: unknown): Position {
  const record = requireRecord(params);
  const position = requireRecord(record.position);
  const line = position.line;
  const character = position.character;
  if (
    typeof line !== "number" ||
    !Number.isInteger(line) ||
    line < 0 ||
    typeof character !== "number" ||
    !Number.isInteger(character) ||
    character < 0
  ) {
    throw new RpcError(
      ErrorCode.InvalidParams,
      "position must have non-negative integer line and character",
    );
  }
  return { line, character };
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new RpcError(ErrorCode.InvalidParams, "Expected an object");
  }
  return value;
}

function requireString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new RpcError(ErrorCode.InvalidParams, `Missing ${path}`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validRequestId(value: unknown): string | number | undefined {
  return typeof value === "string" || typeof value === "number"
    ? value
    : undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

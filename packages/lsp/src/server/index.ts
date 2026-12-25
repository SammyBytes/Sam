import { ErrorCode, type JsonRpcNotification, type JsonRpcOutgoing, type JsonRpcRequest } from "../protocol";
import { Documents } from "./documents";
import { FEATURES } from "./features";
import { isRecord, RpcError, validRequestId } from "./params";

/** Host callbacks for one server instance. */
export interface LanguageServerHost {
  /** Sends one framed-direction message to the client. */
  send(message: JsonRpcOutgoing): void;
  /** Receives internal errors that have no JSON-RPC response. */
  log?(message: string): void;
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
  private readonly documents = new Documents((message) => this.host.send(message));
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

  private sendError(id: string | number | null, code: number, message: string): void {
    this.host.send({ jsonrpc: "2.0", id, error: { code, message } });
  }

  private handleRequest(method: string, params: unknown): unknown {
    if (method === "initialize") return INITIALIZE_RESULT;
    if (method === "shutdown") {
      this.shutdownRequested = true;
      return null;
    }
    const feature = FEATURES.get(method);
    if (!feature) throw new RpcError(ErrorCode.MethodNotFound, `Method not found: ${method}`);
    return feature(this.documents.texts, params);
  }

  private async handleNotification(method: string, params: unknown): Promise<void> {
    switch (method) {
      case "exit":
        this.exited = true;
        this.exitStatus = this.shutdownRequested ? 0 : 1;
        return;
      case "textDocument/didOpen":
        return this.documents.didOpen(params);
      case "textDocument/didChange":
        return this.documents.didChange(params);
      case "textDocument/didClose":
        return this.documents.didClose(params);
      // `initialized`, `didSave`, `$/cancelRequest` and unknown ones need nothing
    }
  }
}

const INITIALIZE_RESULT = {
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

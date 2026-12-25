/** The open documents and the diagnostics published for them. */
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeSource, CheckConfigError, type AnalyzeSourceOptions } from "@sam-lang/analysis";
import { isUiFile } from "@sam-lang/compiler";
import type { Diagnostic } from "@sam-lang/diagnostics";
import { diagnosticToLsp } from "../convert";
import { ErrorCode, type JsonRpcOutgoing, type PublishDiagnosticsParams } from "../protocol";
import { readUri, requireRecord, requireString, RpcError } from "./params";

interface OpenDocument {
  uri: string;
  text: string;
  version?: number;
}

/** Full-document synchronization, one entry per URI. */
export class Documents {
  private readonly open = new Map<string, OpenDocument>();
  private readonly generations = new Map<string, number>();

  constructor(private readonly send: (message: JsonRpcOutgoing) => void) {}

  get texts(): ReadonlyMap<string, OpenDocument> {
    return this.open;
  }

  async didOpen(params: unknown): Promise<void> {
    const textDocument = requireRecord(requireRecord(params).textDocument);
    const uri = requireString(textDocument.uri, "textDocument.uri");
    const text = requireString(textDocument.text, "textDocument.text");

    this.open.set(uri, { uri, text, version: versionOf(textDocument) });
    await this.analyzeAndPublish(uri);
  }

  async didChange(params: unknown): Promise<void> {
    const record = requireRecord(params);
    const textDocument = requireRecord(record.textDocument);
    const uri = requireString(textDocument.uri, "textDocument.uri");
    const changes = record.contentChanges;
    if (!Array.isArray(changes) || changes.length === 0) {
      throw new RpcError(ErrorCode.InvalidParams, "Missing textDocument.contentChanges");
    }

    const existing = this.open.get(uri);
    if (!existing) return;

    const lastChange = requireRecord(changes[changes.length - 1]);
    const text = requireString(lastChange.text, "contentChanges[].text");
    this.open.set(uri, { uri, text, version: versionOf(textDocument) ?? existing.version });
    await this.analyzeAndPublish(uri);
  }

  didClose(params: unknown): void {
    const uri = readUri(params);
    this.open.delete(uri);
    this.nextGeneration(uri);
    this.publish(uri, []);
  }

  /** Makes any analysis still running for this URI stale. */
  private nextGeneration(uri: string): number {
    const generation = (this.generations.get(uri) ?? 0) + 1;
    this.generations.set(uri, generation);
    return generation;
  }

  private async analyzeAndPublish(uri: string): Promise<void> {
    const document = this.open.get(uri);
    if (!document) return;

    const generation = this.nextGeneration(uri);
    const diagnostics = await diagnose(document);
    if (this.generations.get(uri) !== generation) return;
    if (this.open.get(uri)?.text !== document.text) return;

    this.publish(uri, diagnostics, document.version);
  }

  private publish(uri: string, diagnostics: Diagnostic[], version?: number): void {
    const params: PublishDiagnosticsParams = {
      uri,
      diagnostics: diagnostics.map(diagnosticToLsp),
      ...(version === undefined ? {} : { version }),
    };
    this.send({ jsonrpc: "2.0", method: "textDocument/publishDiagnostics", params });
  }
}

/** The same pipeline as `sam check`; a broken `sam.toml` is shown in the document. */
async function diagnose(document: OpenDocument): Promise<Diagnostic[]> {
  // a `.ui.sb` is a drawing, not a program: the analyzer has nothing to say about it
  if (isUiFile(document.uri)) return [];
  try {
    return await analyzeSource(document.text, analysisOptionsForUri(document.uri));
  } catch (error) {
    if (!(error instanceof CheckConfigError)) throw error;
    return [{ code: "config/invalid", severity: "error", message: error.message }];
  }
}

function versionOf(textDocument: Record<string, unknown>): number | undefined {
  return typeof textDocument.version === "number" ? textDocument.version : undefined;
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

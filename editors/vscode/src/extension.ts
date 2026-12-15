import {
  window,
  workspace,
  type ExtensionContext,
  type LogOutputChannel,
} from "vscode";
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
} from "vscode-languageclient/node";
import {
  CONFIGURATION_SECTION,
  SERVER_ARGS,
  SERVER_PATH_SETTING,
  resolveServerPath,
} from "./config";

let client: LanguageClient | undefined;
let outputChannel: LogOutputChannel | undefined;

/** Reads `sam.serverPath`, falling back to `sam` on `PATH`. */
function configuredServerPath(): string {
  return resolveServerPath(
    workspace
      .getConfiguration(CONFIGURATION_SECTION)
      .get<string>(SERVER_PATH_SETTING),
  );
}

/**
 * Starts the Sam language server and connects it to `.sb` documents.
 *
 * @remarks
 * The extension is a thin client: every language feature comes from
 * `sam lsp`. Full document synchronization and the supported requests are
 * negotiated from the server capabilities.
 */
export async function activate(context: ExtensionContext): Promise<void> {
  const channel = window.createOutputChannel("Sam Language Server", {
    log: true,
  });
  outputChannel = channel;
  context.subscriptions.push(channel);

  const serverOptions: ServerOptions = {
    command: configuredServerPath(),
    args: [...SERVER_ARGS],
    options: {
      cwd: workspace.workspaceFolders?.[0]?.uri.fsPath,
      env: process.env,
    },
  };

  const clientOptions: LanguageClientOptions = {
    documentSelector: [
      { scheme: "file", language: "sam" },
      { scheme: "untitled", language: "sam" },
    ],
    outputChannel: channel,
    traceOutputChannel: channel,
  };

  const instance = new LanguageClient(
    "sam-lsp",
    "Sam Language Server",
    serverOptions,
    clientOptions,
  );
  client = instance;
  context.subscriptions.push({
    dispose: () => {
      void instance.stop();
    },
  });

  try {
    await instance.start();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const command = configuredServerPath();
    channel.appendLine(`Failed to start '${command} lsp': ${message}`);
    void window.showErrorMessage(
      `Sam: could not start the language server with '${command}'. Install Sam and make sure it is on PATH, or set 'sam.serverPath' to the executable.`,
    );
  }
}

/** Stops the language server when the extension is deactivated. */
export async function deactivate(): Promise<void> {
  const active = client;
  client = undefined;
  if (!active) return;

  try {
    await active.stop();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    outputChannel?.appendLine(`Failed to stop the language server: ${message}`);
  }
}

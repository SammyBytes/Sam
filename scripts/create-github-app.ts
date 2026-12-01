#!/usr/bin/env bun
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import {
  buildManifest,
  parseManifestCallback,
  renderManifestPage,
  upsertEnvFile,
} from "./lib/github-app-manifest";

interface Options {
  name: string;
  homepage: string;
  org?: string;
  port: number;
  keyFile: string;
  envFile: string;
  repo?: string;
  writeEnv: boolean;
  open: boolean;
}

interface ConversionResponse {
  id: number;
  slug: string;
  name: string;
  pem: string;
  html_url?: string;
}

type RunResult =
  | {
      ok: true;
      id: number;
      slug: string;
      keyFile: string;
      envFile: string;
      installUrl: string;
      addedToDotEnv: string[];
    }
  | { ok: false; error: string };

function usage(): string {
  return `Create the Sam GitHub App with the manifest flow.

Usage:
  bun run create:github-app [options]

Options:
  --name <name>        App name (default: Sam)
  --homepage <url>     App homepage (default: origin remote)
  --org <login>        Create the app under an organization
  --port <number>      Local callback port (default: 38080)
  --key-file <path>    Where to write the PEM (default: ~/.config/sam/sam-app.pem)
  --env-file <path>    Where to write the env file (default: ~/.config/sam/github-app.env)
  --repo <owner/repo>  Record the repository for installation discovery
  --write-env          Append missing keys to ./.env
  --no-open            Do not open the browser automatically
  --help               Show this help
`;
}

function parseArgs(argv: string[]): Options | { help: true } {
  const home = os.homedir();
  const options: Options = {
    name: "Sam",
    homepage: defaultHomepage(),
    port: 38080,
    keyFile: path.join(home, ".config", "sam", "sam-app.pem"),
    envFile: path.join(home, ".config", "sam", "github-app.env"),
    writeEnv: false,
    open: true,
  };

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    const next = () => {
      const value = argv[++index];
      if (!value) throw new Error(`Missing value for ${arg}`);
      return value;
    };

    switch (arg) {
      case "--help":
      case "-h":
        return { help: true };
      case "--name":
        options.name = next();
        break;
      case "--homepage":
        options.homepage = next();
        break;
      case "--org":
        options.org = next();
        break;
      case "--port":
        options.port = Number.parseInt(next(), 10);
        break;
      case "--key-file":
        options.keyFile = path.resolve(next());
        break;
      case "--env-file":
        options.envFile = path.resolve(next());
        break;
      case "--repo":
        options.repo = next();
        break;
      case "--write-env":
        options.writeEnv = true;
        break;
      case "--no-open":
        options.open = false;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!Number.isInteger(options.port) || options.port < 0) {
    throw new Error("--port must be a non-negative integer.");
  }

  return options;
}

function defaultHomepage(): string {
  try {
    const proc = Bun.spawnSync({
      cmd: ["git", "remote", "get-url", "origin"],
      stdout: "pipe",
      stderr: "pipe",
    });
    if (proc.exitCode !== 0) return "https://github.com";

    const remote = proc.stdout.toString().trim().replace(/\.git$/, "");
    const ssh = /^git@([^:]+):(.+)$/.exec(remote);
    if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
    return remote;
  } catch {
    return "https://github.com";
  }
}

function openBrowser(url: string): void {
  const command =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "cmd"
        : "xdg-open";
  const args =
    process.platform === "win32" ? ["/c", "start", "", url] : [url];

  try {
    Bun.spawn({ cmd: [command, ...args], stdout: "ignore", stderr: "ignore" });
  } catch {
    console.log(`Open this URL in your browser:\n  ${url}`);
  }
}

function htmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function convertManifest(code: string): Promise<ConversionResponse> {
  const response = await fetch(
    `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "sam-create-github-app",
      },
    },
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `GitHub rejected the manifest conversion (HTTP ${response.status}): ${body}`,
    );
  }

  return (await response.json()) as ConversionResponse;
}

function writeCredentials(
  conversion: ConversionResponse,
  options: Options,
): {
  keyFile: string;
  envFile: string;
  installUrl: string;
  addedToDotEnv: string[];
} {
  fs.mkdirSync(path.dirname(options.keyFile), {
    recursive: true,
    mode: 0o700,
  });
  fs.writeFileSync(options.keyFile, conversion.pem, { mode: 0o600 });

  const entries: Record<string, string> = {
    SAM_GITHUB_APP_ID: String(conversion.id),
    SAM_GITHUB_APP_PRIVATE_KEY_FILE: options.keyFile,
    SAM_GITHUB_APP_SLUG: conversion.slug,
    ...(options.repo ? { SAM_GITHUB_APP_REPOSITORY: options.repo } : {}),
  };

  fs.mkdirSync(path.dirname(options.envFile), {
    recursive: true,
    mode: 0o700,
  });
  fs.writeFileSync(
    options.envFile,
    `${Object.entries(entries)
      .map(([key, value]) => `${key}=${value}`)
      .join("\n")}\n`,
    { mode: 0o600 },
  );

  const addedToDotEnv = options.writeEnv
    ? upsertEnvFile(path.resolve(".env"), entries)
    : [];

  return {
    keyFile: options.keyFile,
    envFile: options.envFile,
    installUrl: `https://github.com/apps/${conversion.slug}/installations/new`,
    addedToDotEnv,
  };
}

async function main(): Promise<number> {
  let options: Options | { help: true };
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(usage());
    return 2;
  }

  if ("help" in options) {
    console.log(usage());
    return 0;
  }

  const state = randomBytes(32).toString("hex");
  let manifest: ReturnType<typeof buildManifest>;
  let actionBase = "https://github.com/settings/apps/new";
  let settle: (result: RunResult) => void = () => {};
  let settled = false;

  const done = new Promise<RunResult>((resolve) => {
    settle = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
  });

  const server = createServer((request, response) => {
    const url = new URL(
      request.url ?? "/",
      `http://127.0.0.1:${serverAddressPort()}`,
    );

    if (request.method === "GET" && url.pathname === "/") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(renderManifestPage(manifest, state, actionBase));
      return;
    }

    if (request.method === "GET" && url.pathname === "/callback") {
      const callback = parseManifestCallback(url.searchParams, state);
      if (!callback.ok) {
        response.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
        response.end(callback.error);
        settle({ ok: false, error: callback.error });
        return;
      }

      void (async () => {
        try {
          const conversion = await convertManifest(callback.code);
          const written = writeCredentials(conversion, options);

          response.writeHead(200, {
            "content-type": "text/html; charset=utf-8",
          });
          response.end(
            `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sam app created</title></head><body>
              <h1>GitHub App created</h1>
              <p><strong>${htmlEscape(conversion.name)}</strong> (id ${conversion.id}, slug <code>${htmlEscape(conversion.slug)}</code>).</p>
              <p>Install it on the repository, then return to the terminal.</p>
              <p><a href="${htmlEscape(written.installUrl)}">Install the app</a></p>
            </body></html>`,
            () =>
              settle({
                ok: true,
                id: conversion.id,
                slug: conversion.slug,
                ...written,
              }),
          );
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          console.error(`Manifest conversion failed: ${message}`);
          response.writeHead(500, {
            "content-type": "text/plain; charset=utf-8",
          });
          response.end(
            "Could not create the GitHub App. Check the terminal for details.",
          );
          settle({ ok: false, error: message });
        }
      })();
      return;
    }

    if (url.pathname === "/favicon.ico") {
      response.writeHead(204);
      response.end();
      return;
    }

    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("not found");
  });

  function serverAddressPort(): number {
    const address = server.address();
    return typeof address === "object" && address ? address.port : options.port;
  }

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(options.port, "127.0.0.1", () => resolve());
    });
  } catch (error) {
    console.error(
      `Could not listen on 127.0.0.1:${options.port}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    console.error("Try a different --port.");
    return 1;
  }

  const port = serverAddressPort();
  const callbackUrl = `http://127.0.0.1:${port}/callback`;
  actionBase = options.org
    ? `https://github.com/organizations/${options.org}/settings/apps/new`
    : "https://github.com/settings/apps/new";
  manifest = buildManifest({
    name: options.name,
    homepage: options.homepage,
    redirectUrl: callbackUrl,
    description: "Automation identity for Sam runs. Operated by a human owner.",
  });

  console.log("Creating a GitHub App with the manifest flow.");
  console.log(`  name:     ${options.name}`);
  console.log(`  homepage: ${options.homepage}`);
  console.log(`  callback: ${callbackUrl}`);
  console.log("");
  console.log("Complete the flow in your browser. It expires in 10 minutes.");

  const timeout = setTimeout(
    () => settle({ ok: false, error: "Timed out after 10 minutes." }),
    10 * 60 * 1000,
  );

  const onSignal = () => settle({ ok: false, error: "Cancelled." });
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  const localUrl = `http://127.0.0.1:${port}/`;
  if (options.open) {
    openBrowser(localUrl);
  } else {
    console.log(`Open this URL: ${localUrl}`);
  }

  const result = await done;
  clearTimeout(timeout);
  process.removeListener("SIGINT", onSignal);
  process.removeListener("SIGTERM", onSignal);
  await new Promise<void>((resolve) => server.close(() => resolve()));

  if (!result.ok) {
    console.error(`\n${result.error}`);
    return 1;
  }

  console.log("");
  console.log(`GitHub App created: ${result.slug} (id ${result.id}).`);
  console.log(`  private key: ${result.keyFile}`);
  console.log(`  env file:    ${result.envFile}`);
  if (result.addedToDotEnv.length > 0) {
    console.log(`  .env:        added ${result.addedToDotEnv.join(", ")}`);
  }
  console.log("");
  console.log("Load the env file, for example:");
  console.log(`  set -a; source ${result.envFile}; set +a`);
  console.log("");
  console.log("Then install the app on the repository:");
  console.log(`  ${result.installUrl}`);

  if (options.open) openBrowser(result.installUrl);

  return 0;
}

if (import.meta.main) {
  process.exit(await main());
}

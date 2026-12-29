#!/usr/bin/env bun
import { hardenProcess } from "@sam-lang/runtime";
import { defineCommand, runMain } from "citty";

// before any command reads a key: no agent or check of the same user may read it from here
hardenProcess();

const main = defineCommand({
  meta: {
    name: "sam",
    version: "0.15.0",
    description: "Sam (.sb) declarative DSL compiler & runtime runner",
  },
  subCommands: {
    run: () => import("./commands/run").then((m) => m.default),
    audit: () => import("./commands/audit").then((m) => m.default),
    stats: () => import("./commands/stats").then((m) => m.default),
    compile: () => import("./commands/compile").then((m) => m.default),
    check: () => import("./commands/check").then((m) => m.default),
    plan: () => import("./commands/plan").then((m) => m.default),
    serve: () => import("./commands/serve").then((m) => m.default),
    approvals: () => import("./commands/approvals").then((m) => m.list),
    approve: () => import("./commands/approvals").then((m) => m.approve),
    deny: () => import("./commands/approvals").then((m) => m.deny),
    init: () => import("./commands/init").then((m) => m.default),
    fmt: () => import("./commands/fmt").then((m) => m.default),
    mcp: () => import("./commands/mcp").then((m) => m.default),
    lsp: () => import("./commands/lsp").then((m) => m.default),
    store: () => import("./commands/store").then((m) => m.default),
    copies: () => import("./commands/copies").then((m) => m.default),
    ast: () => import("./commands/ast").then((m) => m.default).catch(() => {
      console.error("AST command module not found.");
      process.exit(1);
    }),
  },
});

// Top-level await keeps the process alive until the command settles. Without
// it, Bun on Windows can exit 0 mid-await while a `Bun.file()` read is pending
// (oven-sh/bun#39787), silently skipping the command's output and exit code.
await runMain(main);

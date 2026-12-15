import { defineCommand } from "citty";
import { serveStdio } from "@sam-lang/lsp";

export default defineCommand({
  meta: {
    name: "lsp",
    description: "Run the Sam language server over stdio for editors",
  },
  async run() {
    process.exit(await serveStdio());
  },
});

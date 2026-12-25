import { verifyAudit } from "@sam-lang/runtime";
import { defineCommand } from "citty";
import { resolve } from "node:path";
import { ExitCode } from "../exitCodes";

export default defineCommand({
  meta: { name: "audit", description: "Check that a run's audit record was not edited" },
  args: {
    file: { type: "positional", required: true, description: "A .jsonl file under .sam/audit" },
  },
  async run({ args }) {
    const file = Bun.file(resolve(args.file));
    if (!(await file.exists())) {
      console.error(`No such file: ${args.file}`);
      process.exit(ExitCode.Usage);
    }

    const checked = verifyAudit(await file.text());
    if (!checked.ok) {
      console.error(`broken: line ${checked.line} ${checked.reason}`);
      process.exit(ExitCode.Internal);
    }
    console.log(`ok: ${checked.entries} entries, head ${checked.head}`);
  },
});

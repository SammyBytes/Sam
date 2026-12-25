import { CheckConfigError, loadServeConfig } from "@sam-lang/analysis";
import { defineCommand } from "citty";
import { resolve } from "node:path";
import { ExitCode } from "../exitCodes";
import { loadTriggers } from "./serve/load";
import { startServer } from "./serve/server";

export default defineCommand({
  meta: { name: "serve", description: "Run flows when events arrive or on a schedule, as configured in sam.toml" },
  args: {
    dir: { type: "positional", required: false, description: "Project folder (default: this one)" },
    check: { type: "boolean", description: "Validate the configuration and every flow, then exit" },
  },
  async run({ args }) {
    let started: Awaited<ReturnType<typeof startServer>>;
    try {
      const config = await loadServeConfig(resolve(args.dir ?? "."));
      const loaded = await loadTriggers(config);
      if (args.check) {
        console.log(`ok: ${loaded.routes.size} webhook(s), ${loaded.schedules.length} schedule(s)`);
        return;
      }
      started = await startServer(config, loaded);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(error instanceof CheckConfigError ? ExitCode.Usage : ExitCode.Compile);
    }

    console.error(`sam serve: listening on ${started.url}`);
    await new Promise<void>((done) => {
      process.once("SIGINT", () => done());
      process.once("SIGTERM", () => done());
    });
    console.error("sam serve: stopping; waiting for running flows");
    await started.stop();
    process.exit(0);
  },
});

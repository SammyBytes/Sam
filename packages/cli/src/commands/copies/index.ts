import { defineCommand } from "citty";
import { ExitCode } from "../../exitCodes";

/** `sam copies`: what `vcs { provider: directory }` left to be reviewed in a folder. */
export default defineCommand({
  meta: { name: "copies", description: "Review, apply or discard the copies of a folder left by agents" },
  args: {
    action: { type: "positional", required: true, description: "list, diff, apply or discard" },
    project: { type: "string", default: ".", description: "The project folder" },
    copy: { type: "string", description: "The copy, as `list` gives its path" },
    file: { type: "string", description: "The file to show (diff)" },
    "leave-out": { type: "string", description: "A file that is not applied unless the project already had it" },
  },
  async run({ args }) {
    const { applyCopy, copyDiff, discardCopy, listCopies } = await import("@sam-lang/runtime");
    const leaveOut = args["leave-out"] ? [args["leave-out"]] : [];
    const fail = (message: string, code: ExitCode = ExitCode.Usage): never => {
      console.error(message);
      process.exit(code);
    };
    const need = (value: string | undefined, name: string): string => value ?? fail(`'${args.action}' needs --${name}.`);
    try {
      if (args.action === "list") console.log(JSON.stringify(listCopies(args.project, leaveOut)));
      else if (args.action === "diff") process.stdout.write(copyDiff(args.project, need(args.copy, "copy"), need(args.file, "file")));
      else if (args.action === "apply") applyCopy(args.project, need(args.copy, "copy"), leaveOut);
      else if (args.action === "discard") discardCopy(args.project, need(args.copy, "copy"));
      else fail(`Unknown action '${args.action}': use list, diff, apply or discard.`);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error), ExitCode.Internal);
    }
  },
});

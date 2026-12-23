import { FluentBundle, FluentResource, type FluentVariable } from "@fluent/bundle";
import en from "./en.ftl" with { type: "text" };

const bundle = new FluentBundle("en", { useIsolating: false });
const errors = bundle.addResource(new FluentResource(en));
if (errors.length) throw new Error(`en.ftl: ${errors[0]!.message}`);

/** The text of a message. A missing one shows its id, so it is noticed. */
export function t(id: string, args?: Record<string, FluentVariable>): string {
  const pattern = bundle.getMessage(id)?.value;
  return pattern ? bundle.formatPattern(pattern, args, []) : id;
}

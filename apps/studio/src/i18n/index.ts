// The editor's words, in Mozilla's Fluent format, in the language chosen in the menu.
import { FluentBundle, FluentResource, type FluentVariable } from "@fluent/bundle";
import { language, type Language } from "../menu/i18n";
export { language };
import en from "./en.ftl" with { type: "text" };
import es from "./es.ftl" with { type: "text" };

const load = (name: Language, source: string): FluentBundle => {
  const bundle = new FluentBundle(name, { useIsolating: false });
  const errors = bundle.addResource(new FluentResource(source));
  if (errors.length) throw new Error(`editor ${name}.ftl: ${errors[0]!.message}`);
  return bundle;
};
export const bundles: Record<Language, FluentBundle> = { en: load("en", en), es: load("es", es) };

/** The text of a message; what reads it in the page changes when the language does. */
export function tr(id: string, args?: Record<string, FluentVariable>): string {
  const bundle = bundles[language()];
  const pattern = bundle.getMessage(id)?.value;
  return pattern ? bundle.formatPattern(pattern, args, []) : id;
}

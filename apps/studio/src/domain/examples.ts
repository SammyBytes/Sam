// The example flows that ship with the app, and what to tell the person about each.

export type ExampleInfo = { file: string; title: string; note: string };

/** Shown in this order. An example file on disk that is not listed here is not offered. */
export const EXAMPLES: ExampleInfo[] = [
  { file: "studio_tour.sb", title: "Tour of every node", note: "Agents, checks, branches and nested loops. Try a dry run: it needs no keys." },
  { file: "studio_live.sb", title: "A live run", note: "Two Groq models and Claude Code. Needs a Groq key and Claude Code signed in." },
  { file: "full_pipeline.sb", title: "A release gate", note: "A longer pipeline of agents and checks." },
];

const basename = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** The examples that exist among `paths`, in display order, each with its path. */
export function availableExamples(paths: string[]): (ExampleInfo & { path: string })[] {
  return EXAMPLES.flatMap((info) => {
    const path = paths.find((p) => basename(p) === info.file);
    return path ? [{ ...info, path }] : [];
  });
}

// What a person changed, said by step and field with the value before and after: no code to read. Pure.
import { target, type Changes, type Name } from "./edit";
import { callAt, messageAt, plain, type Block } from "./message";

type Ast = { type: string; [key: string]: any };

/** `who` is the step's name, or empty for a question to the person. */
export type Changed = { who: string; what: Name | "added"; before: string; after: string };

const said = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

export function describe(program: Ast, changes: Changes): Changed[] {
  return Object.entries(changes).flatMap(([key, value]): Changed[] => {
    const [id, what] = key.split("|") as [string, Name];
    const [kind, ...rest] = id.split(":");
    const name = rest.join(":");
    if (kind === "use") {
      const was = messageAt(program, name);
      return [{ who: callAt(program, name)?.agentName ?? "", what, before: was ? plain(was.blocks) : "", after: plain(JSON.parse(String(value)) as Block[]) }];
    }
    const step = { type: "step", id: "", key: "", kind, name, spot: name, details: [] } as Parameters<typeof target>[1];
    const field = target(program, step)?.fields.find((f) => f.name === what);
    return [{ who: kind === "approve" ? "" : name, what, before: said(field?.value), after: said(value) }];
  });
}

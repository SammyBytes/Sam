// A flow on disk: a `.ui.sb`. Projects from before kept it as JSON, which is still read.
import { parseUi, printUi, type UiValue } from "@sam-lang/compiler/ui";
import { type Flow, type Step } from "./types";

const HEADER = "// The drawing of this flow. Sam Studio reads and writes it; the program it runs is the .sb next to it.\n";

export function toDrawing(flow: Flow): string {
  const steps = Object.fromEntries(Object.entries(flow.steps).map(([id, { id: _own, ...step }]) => [id, step as Record<string, UiValue>]));
  return HEADER + printUi({ name: flow.name, steps, links: flow.links });
}

/** The flow a saved text holds; `null` when it is not a drawing of Studio's. */
export function fromDrawing(text: string | null): Flow | null {
  if (text === null) return null;
  try {
    const flow = text.trimStart().startsWith("{") ? (JSON.parse(text) as Flow) : fromUi(text);
    return flow?.steps?.start ? flow : null;
  } catch {
    return null;
  }
}

function fromUi(text: string): Flow {
  const { name, steps, links } = parseUi(text);
  // the id is the step's own name in the file
  return { name, links, steps: Object.fromEntries(Object.entries(steps).map(([id, step]) => [id, { ...step, id } as unknown as Step])) };
}

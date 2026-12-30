// A check: the command that has to end well.

import { useStep, type Can } from "./shared";
import { CommandSection } from "./fields";

export function CheckPanel(props: { id: string; can?: Can }) {
  const { step, set } = useStep(() => props.id);
  return <CommandSection locked={Boolean(props.can && !props.can.has("command"))} value={step().command} onInput={(command) => set({ command }, "command")} />;
}

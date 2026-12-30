// A check: the command that has to end well.

import { useStep } from "./shared";
import { CommandSection } from "./fields";

export function CheckPanel(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  return <CommandSection value={step().command} onInput={(command) => set({ command }, "command")} />;
}

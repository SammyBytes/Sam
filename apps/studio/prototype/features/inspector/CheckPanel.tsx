// A check: the command that has to end well.

import { useStep } from "./shared";
import { tr } from "../../i18n";

export function CheckPanel(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  return (
    <>
      <section>
        <h3>{tr("command")}</h3>
        <input class="mono" value={step().command} onInput={(e) => set({ command: e.currentTarget.value }, "command")} />
        <p class="help">{tr("command-note")}</p>
      </section>
    </>
  );
}

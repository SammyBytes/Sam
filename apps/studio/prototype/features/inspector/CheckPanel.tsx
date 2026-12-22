// A check: the command that has to end well.

import { useStep } from "./shared";

export function CheckPanel(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  return (
    <>
      <section>
        <h3>Comando</h3>
        <input class="mono" value={step().command} onInput={(e) => set({ command: e.currentTarget.value }, "command")} />
        <p class="help">Devuelve «ok» si termina bien.</p>
      </section>
    </>
  );
}

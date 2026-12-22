// The entry: the text rehearsals start from.

import { run, setInput } from "../../state/rehearsal";

export function StartPanel() {
  return (
    <>
      <section>
        <h3>Lo que llega al flujo</h3>
        <textarea rows="3" aria-label="Texto de prueba" value={run().input} onInput={(e) => setInput(e.currentTarget.value)} />
        <p class="help">Este es el texto de prueba: con él se ensaya.</p>
      </section>
    </>
  );
}

import { For, Show } from "solid-js";
import { testing } from "../topbar/TopBar";
import { list, open, selected } from "../../state/store";
import { palette } from "../../state/ui";

export function Hints() {
  const rows = (): [string, string][] => {
    if (palette()) return [["↑ ↓", "elegir"], ["Enter", "añadir"], ["Esc", "cerrar"]];
    if (list().length < 2) return [];
    if (selected()) return [["A", "añadir después"], ["Enter", "abrir"], ["Supr", "quitar"]];
    return [["A", "añadir un paso"], ["?", "atajos"]];
  };
  return <Show when={!open() && !testing() && rows().length > 0}><footer class="hints"><For each={rows()} keyed={false}>{(row) => <span><kbd>{row()[0]}</kbd>{row()[1]}</span>}</For></footer></Show>;
}

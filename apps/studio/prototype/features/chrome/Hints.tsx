import { For, Show } from "solid-js";
import { testing } from "../topbar/TopBar";
import { list, open, selected } from "../../state/store";
import { palette } from "../../state/ui";
import { tr } from "../../i18n";

export function Hints() {
  const rows = (): [string, string][] => {
    if (palette()) return [["↑ ↓", tr("hint-choose")], ["Enter", tr("hint-add")], ["Esc", tr("hint-close")]];
    if (list().length < 2) return [];
    if (selected()) return [["A", tr("hint-add-after")], ["Enter", tr("hint-open")], ["Supr", tr("hint-remove")]];
    return [["A", tr("hint-add-step")], ["?", tr("hint-keys")]];
  };
  return <Show when={!open() && !testing() && rows().length > 0}><footer class="hints"><For each={rows()} keyed={false}>{(row) => <span><kbd>{row()[0]}</kbd>{row()[1]}</span>}</For></footer></Show>;
}

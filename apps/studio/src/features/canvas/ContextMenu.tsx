import { Show } from "solid-js";
import { world } from "../../actions/navigate";
import { centre } from "../../actions/pointer";
import { canCopy, clipboard, copy, drop, duplicate, paste } from "../../actions/steps";
import { type Spot, setContext, setPalette } from "../../state/ui";
import { Layer } from "../../ui/layers";
import { tr } from "../../i18n";

/** What a right click offers: on a step, what can be done with it; on empty space, what can be put there. */
export function ContextMenu(props: { at: Spot }) {
  const then = (act: () => void) => () => { setContext(null); act(); };
  const here = () => centre(world(props.at.x, props.at.y));
  const item = (label: string, keys: string, act: () => void, disabled = false) => (
    <button type="button" role="menuitem" disabled={disabled} onClick={then(act)}><span>{label}</span><kbd>{keys}</kbd></button>
  );
  return (
    <>
      <Layer close={() => setContext(null)} />
      <div class="catch" onPointerDown={() => setContext(null)} onContextMenu={(e) => { e.preventDefault(); setContext(null); }} />
      <div class="context" role="menu" style={{ left: `${Math.min(props.at.x, window.innerWidth - 220)}px`, top: `${Math.min(props.at.y, window.innerHeight - 180)}px` }} onPointerDown={(e) => e.stopPropagation()}>
        <Show when={props.at.card} fallback={<>
          {item(tr("add-a-step"), "A", () => setPalette({ at: here(), screen: { x: props.at.x, y: props.at.y } }))}
          {item(tr("context-paste"), "Ctrl V", () => paste(here()), !clipboard())}
        </>}>
          {(id) => <>
            {item(tr("context-copy"), "Ctrl C", () => copy(id()), !canCopy(id()))}
            {item(tr("context-paste"), "Ctrl V", () => paste(here()), !clipboard())}
            {item(tr("context-duplicate"), "Ctrl D", () => duplicate(id()), !canCopy(id()))}
            {item(tr("remove"), "Del", () => drop(id()), id() === "start")}
          </>}
        </Show>
      </div>
    </>
  );
}

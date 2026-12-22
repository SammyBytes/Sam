import { For, Show } from "solid-js";
import { wireStart } from "../../actions/pointer";
import { drop, duplicate } from "../../actions/steps";
import { W, isLoop } from "../../core/geometry";
import { bodyOf, outputs } from "../../core/graph";
import { boxOf, exit } from "./shared";
import { place } from "../../state/motion";
import { flow, list } from "../../state/store";
import { Icon } from "../../ui/Icon";

export function Outputs(props: { id: string }) {
  const step = () => flow().steps[props.id]!;
  const shown = () => outputs(step().kind).filter((o) => o.id !== "body");
  const origin = () => (isLoop(step().kind) ? boxOf(props.id) : { ...place(props.id), w: W });
  const free = (out: string) => !flow().links.some((l) => l.from === props.id && l.out === out) && !(props.id === "start" && list().length < 2);
  const inside = () => Object.values(flow().steps).some((s) => isLoop(s.kind) && bodyOf(flow(), s.id).includes(props.id));
  return (
    <For each={shown()}>
      {(o) => (
        <div class="out" style={{ top: `${exit(props.id, o.id).y - origin().y}px` }} data-free={free(o.id) ? "" : undefined} data-branch={step().kind === "if" ? o.id : undefined}>
          <button type="button" class="port port--out" aria-label={`Añadir o conectar después de ${step().name} ${o.label}`} onPointerDown={(e) => wireStart(e, { id: props.id, out: o.id })} onClick={(e) => e.stopPropagation()} />
          <Show when={o.label && !free(o.id)}><span class="out__label">{o.label}</span></Show>
          <span class="out__stub"><button type="button" tabindex="-1" class="out__add" data-named={step().kind === "if" ? "" : undefined} data-inside={inside() && !o.label ? "" : undefined} title={inside() ? "Añadir otro paso dentro" : undefined} aria-label={`Añadir después de ${step().name} ${o.label}`} onPointerDown={(e) => wireStart(e, { id: props.id, out: o.id })}>{step().kind === "if" ? <><b>{o.id === "yes" ? "Sí" : "No"} · termina aquí</b><small>+ añadir un paso</small></> : "+"}</button></span>
        </div>
      )}
    </For>
  );
}

export function Tools(props: { id: string; copy?: boolean }) {
  return (
    <div class="card__tools" onPointerDown={(e) => e.stopPropagation()}>
      <Show when={props.copy}><button type="button" title="Duplicar (Ctrl D)" aria-label="Duplicar" onClick={() => duplicate(props.id)}><Icon d="M9 9h10v11H9zM15 9V4H5v11h4" /></button></Show>
      <button type="button" title="Quitar (Supr)" aria-label="Quitar" onClick={() => drop(props.id)}><Icon d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></button>
    </div>
  );
}

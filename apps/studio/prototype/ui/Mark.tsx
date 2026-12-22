import { LOGOS } from "../core/logos";
import { type ProviderId, providerOf } from "../core/providers";

export function Mark(props: { id: ProviderId }) {
  return (
    <span class="mark" data-provider={props.id} style={{ "--mark": providerOf(props.id).color }} title={providerOf(props.id).title} aria-hidden="true">
      <svg viewBox="0 0 24 24" data-logo={LOGOS[props.id] ? "" : undefined}><path d={LOGOS[props.id] ?? providerOf(props.id).glyph} fill-rule="evenodd" /></svg>
    </span>
  );
}

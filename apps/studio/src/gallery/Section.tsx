import type { JSX } from "@solidjs/web";

/** A titled block of the gallery. */
export function Section(props: { title: string; note?: string; children?: JSX.Element }) {
  return (
    <section class="gallery__section">
      <h2 class="gallery__title">{props.title}</h2>
      {props.note && <p class="gallery__note">{props.note}</p>}
      {props.children}
    </section>
  );
}

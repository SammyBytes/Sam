import { createMemo, createSignal, onSettled } from "solid-js";
import { summary } from "./shared";
import { cutMarker, cutOff, refsIn } from "../../core/cut";
import { flow } from "../../state/store";

const middles = (box: HTMLElement) =>
  [...box.querySelectorAll<HTMLElement>(".token")].map((t) => t.offsetTop + t.offsetHeight / 2);

/** Calls `measure` whenever what fits in the box may have changed, until the returned stop. */
function watch(box: HTMLElement, measure: () => void) {
  const text = new MutationObserver(measure);
  text.observe(box, { childList: true, subtree: true, characterData: true, attributes: true });
  const size = new ResizeObserver(measure);
  size.observe(box);
  document.fonts.addEventListener("loadingdone", measure);
  return () => {
    text.disconnect();
    size.disconnect();
    document.fonts.removeEventListener("loadingdone", measure);
  };
}

/** The marker of a card whose summary, or the message in its place, hides values. */
export function useCut(id: string, todo: () => string | undefined) {
  let box: HTMLElement | undefined;
  const [hidden, setHidden] = createSignal<string[]>([]);
  const measure = () => {
    if (!box || !flow().steps[id]) return;
    // a hidden canvas has no height to measure: keep what was last seen
    if (!todo() && !box.clientHeight) return;
    setHidden(cutOff(refsIn(summary(id)), todo() ? null : middles(box), box.clientHeight));
  };
  onSettled(() => {
    if (!box) return;
    const stop = watch(box, measure);
    measure();
    return stop;
  });
  const marker = createMemo(() => cutMarker(flow(), hidden()));
  return { ref: (el: HTMLElement) => { box = el; }, marker };
}

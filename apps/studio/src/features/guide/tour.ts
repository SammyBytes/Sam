// A walk through the editor over the person's own flow: how steps are added, joined and handed each other's answers.
// A part that is not on screen is explained all the same, in the middle: a new project needs it most.
import "driver.js/dist/driver.css";
import "../../styles/guide.css";
import { showTabFor } from "../../state/tabs";
import { select } from "../../actions/navigate";
import { list, flow } from "../../state/store";
import { tr } from "../../i18n";

const SEEN = "sam-guide-seen-2";
export const tourSeen = (): boolean => localStorage.getItem(SEEN) === "1";

/** The agent the example was built with: the menu says which one it found. */
const found = () => new URLSearchParams(location.search).get("agent");
/** Time for the panel to open and the camera to settle. */
const SETTLE = 420;

export async function startTour(): Promise<void> {
  const { driver } = await import("driver.js");
  const agent = found();
  const who = agent === "claude" ? "guide-run-claude" : agent === "opencode" || agent === "ollama" ? "guide-run-local" : agent === "none" ? "guide-run-none" : "guide-run";
  const first = list().find((id) => flow().steps[id]?.kind === "agent");
  /** `panel` steps talk about the agent's panel, which is opened for them. */
  const step = (selector: string | undefined, id: string, text = `${id}-text`, panel = false) => ({
    panel,
    selector,
    popover: { title: tr(id), description: tr(text, { name: agent === "ollama" ? "Ollama" : "OpenCode" }) },
  });
  const all = [
    step(".world .card:not([data-agent])", "guide-input"),
    step(".world .card[data-agent]", "guide-cards"),
    step(".out[data-free] .out__add", "guide-add"),
    step(".port--out", "guide-connect"),
    step(".does", "guide-data", "guide-data-text", true),
    step(".answers-to", "guide-answers", "guide-answers-text", true),
    step(".limit", "guide-limit", "guide-limit-text", true),
    step(".shared", "guide-together"),
    step(".gitnode__box", "guide-branch"),
    step(".top__run:not(.top__execute)", "guide-rehearse"),
    step(".top__execute", "guide-run", who),
    step("[data-connections]", "guide-connections"),
    step("[aria-expanded].top__button", "guide-again"),
  ];
  // the shared copy is only talked about when there is one
  const steps = all.filter((s) => !(s.selector === ".shared" || s.selector === ".gitnode__box") || document.querySelector(s.selector));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const move = (to: number) => {
    const next = steps[to];
    if (!next) return tour.destroy();
    if (first) select(next.panel ? first : null, next.panel);
    if (next.selector) showTabFor(next.selector);
    setTimeout(() => {
      next.selector && document.querySelector(next.selector)?.scrollIntoView({ block: "nearest" });
      tour.moveTo(to);
    }, first ? SETTLE : 0);
  };
  const tour = driver({
    steps: steps.map((s) => ({ element: (s.selector ? () => document.querySelector(s.selector!) ?? undefined : undefined) as never, popover: s.popover })),
    popoverClass: "sam-guide",
    showProgress: true,
    progressText: "{{current}} / {{total}}",
    nextBtnText: tr("guide-next"),
    prevBtnText: tr("guide-back"),
    doneBtnText: tr("done"),
    animate: !reduced,
    smoothScroll: !reduced,
    overlayColor: getComputedStyle(document.documentElement).getPropertyValue("--surface-base").trim(),
    overlayOpacity: 0.75,
    stagePadding: 8,
    stageRadius: 14,
    onNextClick: () => move((tour.getActiveIndex() ?? 0) + 1),
    onPrevClick: () => move((tour.getActiveIndex() ?? 0) - 1),
    onDestroyed: () => { localStorage.setItem(SEEN, "1"); if (first) select(null); },
  });
  if (first) select(null);
  tour.drive();
}

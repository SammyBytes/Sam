// A walk through the editor over the person's own flow, told with what is installed on their computer.
import "driver.js/dist/driver.css";
import "../../styles/guide.css";
import { tr } from "../../i18n";

const SEEN = "sam-guide-seen";
export const tourSeen = (): boolean => localStorage.getItem(SEEN) === "1";

/** The agent the example was built with: the menu says which one it found. */
const found = () => new URLSearchParams(location.search).get("agent");

export async function startTour(): Promise<void> {
  const { driver } = await import("driver.js");
  const agent = found();
  const who = agent === "claude" ? "guide-run-claude" : agent === "opencode" || agent === "ollama" ? "guide-run-local" : agent === "none" ? "guide-run-none" : "guide-run";
  const step = (element: string | undefined, id: string, text = `${id}-text`) => ({ element, popover: { title: tr(id), description: tr(text, { name: agent === "ollama" ? "Ollama" : "OpenCode" }) } });
  // a part that is not on screen (no writer, no frame) is not talked about
  const steps = [
    step(".world .card[data-agent]", "guide-cards"),
    step(".shared", "guide-together"),
    step(".gitnode__box", "guide-branch"),
    step(".top__run:not(.top__execute)", "guide-rehearse"),
    step(".top__execute", "guide-run", who),
    step("[data-connections]", "guide-connections"),
  ].filter((s) => s.element && document.querySelector(s.element));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  driver({
    steps,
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
    onDestroyed: () => localStorage.setItem(SEEN, "1"),
  }).drive();
}

import "driver.js/dist/driver.css";
import type { Before } from "../../domain/guide";
import { TOUR } from "../../domain/guide";
import { markTourSeen } from "../../state/guide";
import "./guide.css";

/** What the app does for the tour: the tour never reaches into the app, it only asks. */
export type TourActions = Record<Before, () => Promise<void> | void> & {
  /** The tour ended (finished or closed): put back what it changed, such as editing being on. */
  finish: () => void;
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The scrim colour of the design tokens, so the tour dims the app the way dialogs do. */
const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Plays the guided tour over the app with Driver.js (loaded only when someone asks for it). */
export async function startTour(actions: TourActions): Promise<void> {
  const { driver } = await import("driver.js");
  await actions[TOUR[0]!.before ?? "flow"]();
  await pause(150);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tour = driver({
    steps: TOUR.map((step) => ({
      element: step.target ? `[data-tour="${step.target}"]` : undefined,
      popover: { title: step.title, description: step.body, side: step.side },
    })),
    popoverClass: "sam-guide",
    showProgress: true,
    progressText: "{{current}} of {{total}}",
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: "Done",
    animate: !reduced,
    smoothScroll: !reduced,
    overlayColor: token("--surface-scrim") || "rgba(8, 10, 14, 0.55)",
    overlayOpacity: 1,
    stagePadding: 8,
    stageRadius: 12,
    onNextClick: async () => {
      const next = TOUR[(tour.getActiveIndex() ?? 0) + 1];
      if (next?.before) {
        await actions[next.before]();
        await pause(250);
      }
      tour.moveNext();
    },
    onDestroyed: () => {
      markTourSeen();
      actions.finish();
    },
  });
  tour.drive();
}

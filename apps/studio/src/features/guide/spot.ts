// The "add here" button of the first lesson: opens the list of steps where it is.
import { world } from "../../actions/navigate";
import { centre } from "../../actions/pointer";
import { setPalette } from "../../state/ui";

export function addStep(r: DOMRect): void {
  const screen = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  setPalette({ at: centre(world(screen.x, screen.y)), screen });
}

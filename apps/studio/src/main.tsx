// Entry point of the flow editor: fonts, design tokens, styles and the app.

import { animateLeaving } from "./ui/leave";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./tokens/tokens.css";
import "./styles/theme.css";
import "./styles/base.css";
import "./styles/canvas.css";
import "./styles/chrome.css";
import "./styles/starters.css";
import "./styles/palette.css";
import "./styles/inspector.css";
import "./styles/schema.css";
import "./styles/providers.css";
import "./styles/run.css";
import "./styles/sheets.css";
import "./styles/narrow.css";
// registers the keyboard shortcuts
import "./features/keyboard";
import { render } from "@solidjs/web";
import { App } from "./app";
import { fit } from "./state/camera";
import { loadEnv } from "./state/env";
import { change, list, load, project } from "./state/store";
import { look } from "./state/branches";
import { readLastSpend } from "./state/execution";
import { startTour, tourSeen } from "./features/guide/tour";
import { startCoach } from "./features/guide/lessons";
import { useInstalled } from "./core/providers";
import { runner } from "./state/runner";

const root = document.getElementById("root")!;
// the flow is renamed from its tab, which belongs to the menu around this editor
window.studioRename = (name) => change((f) => ({ ...f, name }), "name");
animateLeaving(root);

// the models really there, before anything offers one
const models = runner()?.models().then(useInstalled);
// asks a service, so the editor does not wait for it: the list is only read when a menu opens
void runner()?.antigravityModels().then((antigravity) => useInstalled({ antigravity }));
// a project's flow is read from its folder before anything shows. The models are not waited for beyond an
// instant: they are only read when a list opens. A new example is the exception, it is built with one of them.
const asked = new URLSearchParams(location.search);
const soon = asked.has("example") ? models : Promise.race([models, new Promise((r) => setTimeout(r, 120))]);
void Promise.all([load(), soon]).catch((error: unknown) => console.error(error)).then(() => {
  // the menu took this editor off the page while it was loading: there is nothing to draw on, or to start
  if (!window.parent) return;
  render(() => <App />, root);
  // branches left waiting from before show on the board at once
  if (project) void look(project);
  if (project) void readLastSpend(project);
  void loadEnv();
  // the menu's tutorial starts in an empty project; the first example a person opens comes with the tour
  const opened = new URLSearchParams(location.search);
  if (opened.has("guide")) startCoach(Number(opened.get("guide")));
  else if (["fix", "plan", "loop"].includes(opened.get("example") ?? "") && !tourSeen()) setTimeout(() => void startTour(), 900);
  // opened inside a project of the menu: the whole flow in view, whatever the room is
  if (new URLSearchParams(location.search).has("project")) setTimeout(() => list().length > 1 && fit(), 120);
});

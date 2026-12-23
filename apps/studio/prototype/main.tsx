// Entry point of the prototype: fonts, design tokens, styles and the app.

import { animateLeaving } from "./ui/leave";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "../src/tokens/tokens.css";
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
// registers the keyboard shortcuts
import "./features/keyboard";
import { render } from "@solidjs/web";
import { App } from "./app";
import { fit } from "./state/camera";
import { loadEnv } from "./state/env";
import { list, load } from "./state/store";

const root = document.getElementById("root")!;
animateLeaving(root);

// a project's flow is read from its folder before anything shows
void load().catch((error: unknown) => console.error(error)).then(() => {
  render(() => <App />, root);
  void loadEnv();
  // opened inside a project of the menu: the whole flow in view, whatever the room is
  if (new URLSearchParams(location.search).has("project")) setTimeout(() => list().length > 1 && fit(), 120);
});

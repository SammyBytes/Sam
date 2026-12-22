// Entry point of the prototype: fonts, design tokens, styles and the app.

import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "../src/tokens/tokens.css";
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
import { loadEnv } from "./state/env";

render(() => <App />, document.getElementById("root")!);

void loadEnv();

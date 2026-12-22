// Entry point of the prototype: fonts, design tokens, styles and the app.

import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "../src/tokens/tokens.css";
import "./style.css";
// registers the keyboard shortcuts
import "./features/keyboard";
import { render } from "@solidjs/web";
import { App } from "./app";
import { loadEnv } from "./state/env";

render(() => <App />, document.getElementById("root")!);

void loadEnv();

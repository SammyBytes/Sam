import { render } from "@solidjs/web";
import { App } from "./App";
import "./styles/base.css";

// The browser's own menu ("Back", "Reload") has no place in a desktop app.
if (process.env.NODE_ENV === "production") {
  document.addEventListener("contextmenu", (event) => event.preventDefault());
}

render(() => <App />, document.getElementById("root")!);

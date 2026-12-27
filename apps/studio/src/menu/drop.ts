// Files dragged from the computer onto the window. Only the window hears them, so it hands them to the editor in view.
import { getCurrentWebview } from "@tauri-apps/api/webview";

const editor = () => document.querySelector<HTMLIFrameElement>("iframe.editor-frame:not([hidden])")?.contentWindow;

const tell = (name: "studio:drag" | "studio:files", detail: unknown) => {
  const to = editor();
  to?.dispatchEvent(new (to as Window & typeof globalThis).CustomEvent(name, { detail }));
};

if ("__TAURI_INTERNALS__" in globalThis) {
  void getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === "enter") tell("studio:drag", true);
    else if (payload.type === "leave") tell("studio:drag", false);
    else if (payload.type === "drop") {
      tell("studio:drag", false);
      tell("studio:files", payload.paths);
    }
  });
}

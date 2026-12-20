import { createSignal } from "solid-js";

export type Theme = "dark" | "light";

const KEY = "sam-studio-theme";
const root = document.documentElement;

const stored = (): Theme => (localStorage.getItem(KEY) === "light" ? "light" : "dark");
const [theme, setTheme] = createSignal<Theme>(stored());
root.dataset.theme = theme();

export { theme };

/** Switches theme with a short cross-fade, and remembers the choice. */
export function toggleTheme(): void {
  const next: Theme = theme() === "dark" ? "light" : "dark";
  document.body.classList.add("is-theming");
  root.dataset.theme = next;
  localStorage.setItem(KEY, next);
  setTheme(next);
  setTimeout(() => document.body.classList.remove("is-theming"), 300);
}

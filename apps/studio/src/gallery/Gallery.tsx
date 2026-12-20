import { theme, toggleTheme } from "../state/theme";
import { Button } from "../ui";
import "./gallery.css";
import { Colors } from "./sections/Colors";
import { Cards } from "./sections/Cards";
import { Controls } from "./sections/Controls";
import { Icons } from "./sections/Icons";
import { Motion } from "./sections/Motion";
import { Scale } from "./sections/Scale";
import { Status } from "./sections/Status";
import { Type } from "./sections/Type";

/** Every design token and UI component in every state. Development only. */
export function Gallery() {
  return (
    <div class="gallery">
      <header class="gallery__bar">
        <h1 class="gallery__heading">Sam Studio · Gallery</h1>
        <Button variant="secondary" icon={theme() === "dark" ? "sun" : "moon"} onClick={toggleTheme}>
          {theme() === "dark" ? "Light" : "Dark"}
        </Button>
      </header>
      <main class="gallery__main">
        <Colors />
        <Type />
        <Scale />
        <Controls />
        <Status />
        <Cards />
        <Motion />
        <Icons />
      </main>
    </div>
  );
}

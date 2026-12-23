import gallery from "../gallery.html";
import editor from "../editor.html";
import index from "../index.html";

// Port and URL must match `build.devUrl` in src-tauri/tauri.conf.json.
// `/gallery` (every UI component in every state) exists only in development.
const server = Bun.serve({
  port: Number(process.env.STUDIO_PORT ?? 1420),
  development: true,
  routes: { "/gallery": gallery, "/editor.html": editor, "/*": index },
});
console.log(`Sam Studio dev server: ${server.url}  (gallery: ${server.url}gallery)`);

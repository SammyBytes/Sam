import editor from "../editor.html";
import index from "../index.html";
import sbpanel from "../sbpanel.html";

// Port and URL must match `build.devUrl` in src-tauri/tauri.conf.json.
const server = Bun.serve({
  port: Number(process.env.STUDIO_PORT ?? 1420),
  development: true,
  routes: { "/editor.html": editor, "/sbpanel.html": sbpanel, "/*": index },
});
console.log(`Sam Studio dev server: ${server.url}`);

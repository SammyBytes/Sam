import index from "../index.html";

// Port and URL must match `build.devUrl` in src-tauri/tauri.conf.json.
const server = Bun.serve({
  port: 1420,
  development: true,
  routes: { "/*": index },
});
console.log(`Sam Studio dev server: ${server.url}`);

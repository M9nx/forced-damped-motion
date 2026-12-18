import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // Relative asset paths, so the same build works at a domain root or under a sub-path such as
  // GitHub Pages' /<repo>/. Routing is hash-based (#/docs/...), so no server rewrites are needed.
  base: "./",
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    fs: {
      allow: [path.resolve(rootDir, "../..")],
    },
  },
  optimizeDeps: {
    exclude: ["@forced-damped/contracts", "@forced-damped/engine"],
  },
});

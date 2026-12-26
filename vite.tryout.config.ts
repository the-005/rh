// The try-out page (26 Dec): the site's project page and index as one plain
// script that runs from any folder. Not part of the site's build.
//   npx vite build -c vite.tryout.config.ts --outDir <folder>
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  publicDir: false,
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [react({ babel: { plugins: [["babel-plugin-react-compiler"]] } })],
  resolve: {
    alias: [
      { find: "~/src/work/data", replacement: path.resolve(root, "tryout/data.ts") },
      { find: "~", replacement: root },
    ],
  },
  build: {
    emptyOutDir: false,
    lib: { entry: path.resolve(root, "tryout/app.tsx"), formats: ["iife"], name: "rh", fileName: () => "app.js", cssFileName: "app" },
  },
});

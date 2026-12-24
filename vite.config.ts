import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The built page asks for the code it first draws with at once (20 Dec,
 * Lighthouse). The app waits for the site's data before it runs (src/index.tsx),
 * so it was fetched only after the entry had run: page, entry, app. Listed here
 * as a module preload it downloads alongside the entry and still runs only when
 * imported; the stylesheets come early too. Not what the app loads later on
 * demand, the gallery's 3D scene (three.js, 250KB) and the project page:
 * preloaded as well, on a phone's connection they took the bandwidth the first
 * paint needed (1.3s to 2.0s). The entry's own stylesheet (2KB) goes inline,
 * so it no longer holds up the first paint.
 */
function loadAtOnce(): Plugin {
  return {
    name: "rh-load-at-once",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
        const entry = chunks.find((c) => c.isEntry);
        const scripts = new Set<string>();
        const styles = new Set<string>();
        const add = (name: string) => {
          const c = bundle[name];
          if (c?.type !== "chunk" || scripts.has(name) || c === entry) return;
          scripts.add(name);
          for (const css of c.viteMetadata?.importedCss ?? []) styles.add(css);
          for (const dep of c.imports) add(dep);
        };
        // What the entry loads on demand (the app), not what the app does later.
        for (const name of entry?.dynamicImports ?? []) add(name);
        for (const name of entry?.imports ?? []) scripts.delete(name);

        let out = html;
        for (const css of entry?.viteMetadata?.importedCss ?? []) {
          const asset = bundle[css];
          if (asset?.type !== "asset") continue;
          // The disabled link fetches nothing, and tells Vite's loader, as the
          // app's script comes in, that this stylesheet is already on the page.
          out = out.replace(
            new RegExp(`<link rel="stylesheet"[^>]*href="/${css.replace(/[.]/g, "\\.")}"[^>]*>`),
            () => `<style>${asset.source}</style><link rel="stylesheet" href="/${css}" disabled>`
          );
        }
        return {
          html: out,
          tags: [
            ...[...scripts].map((f) => ({
              tag: "link",
              attrs: { rel: "modulepreload", crossorigin: true, href: `/${f}` },
              injectTo: "head" as const,
            })),
            ...[...styles].map((f) => ({
              tag: "link",
              attrs: { rel: "preload", as: "style", crossorigin: true, href: `/${f}` },
              injectTo: "head" as const,
            })),
          ],
        };
      },
    },
  };
}

export default defineConfig({
  base: "/",
  plugins: [
    react({
      babel: {
        plugins: [["babel-plugin-react-compiler"]],
      },
    }),
    loadAtOnce(),
  ],
  resolve: {
    alias: {
      "~": path.resolve(__dirname, "."),
    },
  },
});

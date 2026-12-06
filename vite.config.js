import { defineConfig } from "vite";
import { resolve } from "node:path";
export default defineConfig({
  root: "website",
  publicDir: "../skills/ink-slash/assets",
  base: "/GameDev-AI/",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        home: resolve("website/index.html"),
        slash: resolve("website/ink-slash/index.html"),
      },
    },
  },
});

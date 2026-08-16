import { defineConfig } from "vite";

export default defineConfig({
  // Relative base so the built site works when served from any sub-path.
  base: "./",
  build: {
    outDir: "dist",
    assetsInlineLimit: 0,
  },
});

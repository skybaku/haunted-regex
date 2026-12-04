import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative asset paths, so dist/ works from any static host path.
  base: "./",
  build: {
    rollupOptions: {
      // The comparison, race and signpost room each have a direct entry.
      input: {
        main: resolve(__dirname, "index.html"),
        game: resolve(__dirname, "game.html"),
        signpost: resolve(__dirname, "signpost.html"),
      },
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});

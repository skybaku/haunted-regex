import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative asset paths, so dist/ works from any static host path.
  base: "./",
  build: {
    rollupOptions: {
      // The 2D app stays the main page; the 3D race is a second page beside it.
      input: {
        main: resolve(__dirname, "index.html"),
        game: resolve(__dirname, "game.html"),
      },
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});

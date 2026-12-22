import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Relative asset paths, so the same build works at the root of a domain and
// under the GitHub Pages project path (https://<user>.github.io/spillway/).
export default defineConfig({
  base: "./",
  plugins: [react()],
  define: {
    // Some wallet modules still read Node's `global`.
    global: "globalThis",
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 4096,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});

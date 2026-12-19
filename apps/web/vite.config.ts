import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * GitHub Pages serves this project below /Karmester_rep/.
 * The same base is used in local development so the preview URL is identical.
 */
export default defineConfig({
  base: "/Karmester_rep/",
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true
  }
});

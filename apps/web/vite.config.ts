import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** Vite configuration for the Karmester browser application. */
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true
  }
});

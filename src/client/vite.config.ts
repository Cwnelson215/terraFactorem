import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  root: ".",
  build: {
    outDir: "../dist/public",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/health": "http://localhost:3000",
      // Keeps the browser's Host header, which the server checks against Origin
      "/api": { target: "http://localhost:3000", changeOrigin: false },
    },
  },
});

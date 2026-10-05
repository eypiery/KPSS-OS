import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The UI is a static bundle served by the local bridge (server/http.ts). During `npm run dev:ui`
// Vite proxies /api to the bridge, which must be running on its loopback port.
export default defineConfig({
  plugins: [react()],
  // inline (empty) PostCSS config so the KPSS-OS app's Tailwind config at the repo root is never picked up
  css: { postcss: { plugins: [] } },
  server: {
    host: "127.0.0.1",
    proxy: { "/api": "http://127.0.0.1:4317" },
  },
  preview: { host: "127.0.0.1" },
  // no data: URIs — the bridge CSP only allows same-origin fonts/images
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0 },
});

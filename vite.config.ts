import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  // Locally `netlify dev` sends every unmatched request to Netlify Server (path config is
  // production-only), so browse Vite directly and proxy just the API + WebSocket to it.
  server: { port: 5173, proxy: { "/api": { target: "http://localhost:8888", ws: true, changeOrigin: false } } },
});

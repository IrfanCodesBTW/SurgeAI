import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const backendTarget = "http://127.0.0.1:8000";

// The dashboard API uses root paths, not /api. Proxy each documented surface
// so the Vite dev server stays same-origin with the FastAPI backend.
const apiPaths = [
  "/healthz",
  "/state",
  "/decisions",
  "/metrics",
  "/stream",
  "/map",
  "/scenarios",
  "/sim",
  "/events",
  "/orders",
];

const proxy = Object.fromEntries(
  apiPaths.map((path) => [path, { target: backendTarget, changeOrigin: false }]),
);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
});

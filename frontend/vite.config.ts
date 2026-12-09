import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const backendTarget = "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/healthz": backendTarget,
      "/api": backendTarget,
    },
  },
});

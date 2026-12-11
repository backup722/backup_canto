import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const { VITE_BASE_BACKEND_URL } = loadEnv(mode, ".", "VITE_");
  if (!VITE_BASE_BACKEND_URL?.trim()) throw new Error("VITE_BASE_BACKEND_URL is required");

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": {
          target: VITE_BASE_BACKEND_URL,
          changeOrigin: true,
        },
      },
    },
  };
});

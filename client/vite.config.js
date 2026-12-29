import { fileURLToPath } from "node:url";
import process from "node:process";
import { networkInterfaces } from "node:os";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vite";

const port = Number(process.env.PRASHNIK_WEB_PORT || 5173);
const host = process.env.PRASHNIK_WEB_HOST;
const localOrigins = new Set(Object.values(networkInterfaces()).flat()
  .filter(item => item.family === "IPv4")
  .map(item => "http://" + item.address + ":" + port));

export default defineConfig({
  plugins: [react(), tailwind()],
  server: {
    host: host || "127.0.0.1",
    port,
    fs: { allow: [".", fileURLToPath(new URL("../shared",import.meta.url))] },
    proxy: {
      "/api": {
        target: process.env.PRASHNIK_API_TARGET || "http://127.0.0.1:5000",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (outgoing, incoming) => {
            // Only translate same-origin requests from this machine's development addresses.
            const origin = incoming.headers.origin;
            if (origin === "http://" + incoming.headers.host && localOrigins.has(origin))
              outgoing.setHeader("Origin", "http://localhost:5173");
          });
        },
      },
    },
  },
});

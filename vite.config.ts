import { buildConnector } from "./scripts/build-connector.ts";
import { developmentTunnelHost } from "./src/shared/dev-hosts.ts";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
export default defineConfig({
  plugins: [
    {
      name: "connector-download",
      buildStart: async () => {
        await buildConnector();
      },
    },
    react(),
    cloudflare(),
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    allowedHosts: [developmentTunnelHost],
  },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import componentTagger from "./plugins/component-tagger";

export default defineConfig(({ mode }) => ({
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
    hmr: {
      overlay: false,
      timeout: 15000,
    },
    watch: {
      usePolling: true,
      interval: 500,
      binaryInterval: 500,
    },
  },
  plugins: [react(), mode === "development" && componentTagger()],
  build: {
    rollupOptions: {
      output: {
        // Heavy vendor code in its own cacheable chunks so the lobby paints sooner.
        manualChunks: (id: string) => {
          if (id.includes("node_modules/@solana") || id.includes("node_modules/@coral-xyz")) return "solana";
          if (id.includes("node_modules/framer-motion")) return "motion";
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
}));

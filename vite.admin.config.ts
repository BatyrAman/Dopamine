/**
 * Build of the owner's panel as its own site: `npm run build:admin` → dist-admin/.
 * Deployed as a separate Vercel project (see DEPLOY.md), so the shop has no admin code or /admin page.
 */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: fileURLToPath(new URL("./admin", import.meta.url)),
  plugins: [react(), tailwindcss()],
  build: { outDir: "../dist-admin", emptyOutDir: true },
  server: { port: 5175 },
  preview: { port: 4175 },
});

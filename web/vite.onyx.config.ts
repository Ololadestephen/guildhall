import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Same app as vite.config.ts, built into dist-onyx/ so the gnodev build in
// dist/ (served by `vite preview` on :4173) stays untouched.
// Build:   npx vite build --config vite.onyx.config.ts
// Preview: npx vite preview --config vite.onyx.config.ts --port 4175
export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist-onyx" },
});

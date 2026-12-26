import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

// base: "./" so the built prototype works from any folder or static host.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  // "@/..." points at src, the shadcn-style import path (e.g. "@/components/ui/...").
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    target: "es2020",
    cssCodeSplit: false,
    assetsInlineLimit: 0,
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});

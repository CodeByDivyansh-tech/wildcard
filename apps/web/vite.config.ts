import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

/**
 * Link previews (WhatsApp, Instagram, Discord) need the picture's full address.
 * SITE_URL wins; on Vercel the project's own address is known during the build.
 * Without either, the picture is linked relative to the page.
 */
const site = (process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");
const linkPreview = {
  name: "wildcard-link-preview",
  transformIndexHtml: (html: string) => html.replaceAll("%SITE%", site || "."),
};

// base: "./" so the built prototype works from any folder or static host.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), linkPreview],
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

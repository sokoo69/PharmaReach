import type { MetadataRoute } from "next";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";
import { messagesFor } from "@/lib/i18n/messages";

/**
 * Web app manifest for the MPO PWA. Installed apps open the field app (/m). Text comes from the
 * default locale (bn): the manifest is one static file shared by every user.
 */
export default function manifest(): MetadataRoute.Manifest {
  const app = messagesFor(DEFAULT_LOCALE).app;
  return {
    id: "/m",
    name: app.name,
    short_name: app.name,
    description: app.tagline,
    lang: DEFAULT_LOCALE,
    start_url: "/m",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#0d9488",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

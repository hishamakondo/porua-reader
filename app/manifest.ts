import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "পড়ুয়া (Porua Reader)",
    short_name: "পড়ুয়া",
    description:
      "অফলাইন PDF ও EPUB বুক রিডার — বাংলা ও ইংরেজি ফন্ট, স্টোরেজ সিঙ্ক, বুকমার্ক ও স্টাডি নোট।",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0F172A",
    theme_color: "#0284C7",
    icons: [
      {
        src: "/pwa-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

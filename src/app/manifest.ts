import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BAHITH | بحث",
    short_name: "بحث",
    description: "منصة الخدمات الأكاديمية وإدارة البحث العلمي",
    lang: "ar",
    dir: "rtl",
    start_url: "/auth/continue",
    scope: "/",
    display: "standalone",
    background_color: "#F1F5F9",
    theme_color: "#0F172A",
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

import type { MetadataRoute } from "next";

/**
 * PWA manifest (D014, D047; BUILD-PLAN 2.2). A well-built PWA is the whole mobile strategy.
 *
 * The background is the `canvas` token, so the splash screen is the surface the app paints first
 * (light only, D037), and the theme colour matches the viewport's. The icons are the PNGs from
 * BUILD-PLAN 2.1 (docs/BRAND.md): the ring on `navy-900`, plus the maskable versions Android crops.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Clarix",
    short_name: "Clarix",
    description:
      "Every cooperative you belong to in one place, and a clear answer, before a loan is approved, " +
      "on whether its repayments still fit what you can afford.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F7F7F4",
    theme_color: "#F7F7F4",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Apply for a loan",
        short_name: "Apply",
        url: "/loans/apply",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        // Staff pick the member first; the payment form is per member (/admin/members/[id]/record).
        name: "Record a payment",
        short_name: "Record",
        url: "/admin/members",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}

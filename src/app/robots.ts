import type { MetadataRoute } from "next";
import { PRIVATE_PATHS, isIndexable, siteUrl } from "@/lib/site";

/**
 * robots.txt (D047). Production allows the public pages and blocks every signed-in area; every
 * other deployment blocks everything, so a Preview link is never indexed. A robots.txt rule matches
 * by prefix, so `/admin` also covers everything under it.
 */
export default function robots(): MetadataRoute.Robots {
  if (!isIndexable()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  return {
    rules: { userAgent: "*", allow: "/", disallow: [...PRIVATE_PATHS] },
    sitemap: `${siteUrl()}/sitemap.xml`,
    host: siteUrl(),
  };
}

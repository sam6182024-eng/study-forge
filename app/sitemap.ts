import type { MetadataRoute } from "next";
import { SITE_PAGES, siteUrl } from "@/lib/site";

/** The public pages. Shared kits (/kit/...) are left out: they're marked noindex. */
export default function sitemap(): MetadataRoute.Sitemap {
  return SITE_PAGES.map((page) => ({
    url: siteUrl(page.path),
    changeFrequency: "monthly",
    priority: page.path === "/" ? 1 : 0.5,
  }));
}

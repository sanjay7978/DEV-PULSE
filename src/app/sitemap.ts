import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";

/** Only the indexable pages. Never add a report: it is about a real person. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/trust", "/remove-report"].map((path) => ({ url: `${SITE_URL}${path}` }));
}

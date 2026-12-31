import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";

/**
 * Reports, stories and recruiter links are not blocked here on purpose: they
 * carry `noindex`, and a crawler has to be able to open a page to see it.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}

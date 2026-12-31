/** The public address of this deployment, for metadata, robots.txt and the sitemap. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://dev-pulse-alpha-nine.vercel.app").replace(/\/$/, "");

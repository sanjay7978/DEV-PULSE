import type { NextConfig } from "next";
import { IMAGE_HOSTS, securityHeaders } from "./src/lib/security-headers";

const headers = securityHeaders({ dev: process.env.NODE_ENV === "development", preview: process.env.VERCEL_ENV === "preview" });

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  // /trust reads the committed eval results and counts the tests at runtime.
  outputFileTracingIncludes: {
    // Share images read their fonts from disk (src/lib/share-fonts.ts).
    "/api/wrapped/**": ["./src/assets/fonts/*.ttf"],
    "/report/[[]username[]]/story/opengraph-image": ["./src/assets/fonts/*.ttf"],
    "/trust": ["./eval/results/*.json", "./src/**/__tests__/**/*.test.ts", "./src/**/__tests__/**/*.test.tsx", "./e2e/*.spec.ts"],
  },
  poweredByHeader: false,
  headers: async () => [
    { source: "/:path*", headers: headers.filter(({ key }) => key !== "Content-Security-Policy") },
    // The badge and README card images send a stricter policy of their own, which this one would replace.
    { source: "/((?!api/badge/|api/readme/).*)", headers: headers.filter(({ key }) => key === "Content-Security-Policy") },
  ],
  // Retired pages (Battle, Code symphony, Roast or toast): links people already shared still land somewhere useful.
  redirects: async () => [
    { source: "/versus/:a/:b", destination: "/compare?a=:a&b=:b", permanent: false },
    { source: "/versus", destination: "/compare", permanent: false },
    { source: "/report/:username/symphony", destination: "/report/:username", permanent: false },
    // The slides moved onto the one Year in code page, which plays them on arrival.
    { source: "/report/:username/wrapped", destination: "/report/:username/story#play", permanent: false },
    { source: "/report/:username/roast", destination: "/report/:username", permanent: false },
  ],
  images: {
    remotePatterns: IMAGE_HOSTS.map((hostname) => ({ protocol: "https" as const, hostname })),
  },
};

export default nextConfig;

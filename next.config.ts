import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  // /trust reads the committed eval results and counts the tests at runtime.
  outputFileTracingIncludes: {
    "/trust": ["./eval/results/*.json", "./src/**/__tests__/**/*.test.ts", "./src/**/__tests__/**/*.test.tsx", "./e2e/*.spec.ts"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
};

export default nextConfig;

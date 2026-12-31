import demoReport from "@/demo/demo-report";

export const runtime = "nodejs";
export const dynamic = "force-static";

/** The landing page's sample report as a static file, for the tools that run on it in the browser (`src/lib/sample-tools.ts`). */
export function GET(): Response {
  return Response.json(demoReport);
}

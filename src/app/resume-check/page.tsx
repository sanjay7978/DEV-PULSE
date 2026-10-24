import type { Metadata } from "next";
import { ResumeChecker } from "@/components/resume/resume-checker";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { requireSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";

export const metadata: Metadata = { title: "Resume check", robots: { index: false } };

export default async function ResumeCheckPage({ searchParams }: { searchParams: Promise<{ u?: string | string[] }> }) {
  await requireSessionUser();
  const { u } = await searchParams;
  const parsed = typeof u === "string" ? githubUsernameSchema.safeParse(u) : null;

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <div data-print-hide>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Resume check</p>
          <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">Does the code back the resume?</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Upload a resume and the GitHub profile it belongs to. Every skill and project is checked against the public code: what&apos;s backed by code,
            what isn&apos;t visible on GitHub, and what the code shows that the resume leaves out.
          </p>
        </div>
        <div className="mt-8">
          <ResumeChecker initialUsername={parsed?.success ? parsed.data : ""} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

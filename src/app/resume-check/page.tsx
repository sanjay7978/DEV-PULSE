import type { Metadata } from "next";
import { ResumeChecker } from "@/components/resume/resume-checker";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { requireSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";

export const metadata: Metadata = { title: "Resume check", robots: { index: false } };

export default async function ResumeCheckPage({ searchParams }: { searchParams: Promise<{ u?: string | string[] }> }) {
  const user = await requireSessionUser("/resume-check");
  const { u } = await searchParams;
  const parsed = typeof u === "string" ? githubUsernameSchema.safeParse(u) : null;

  return (
    <>
      <AppShell user={user}>
        <PageHeader icon="resume" path="workspace / resume-check" title="Does the code back the resume?">
          Upload a resume and the GitHub profile it belongs to. Every skill and project is checked against the public code: what&apos;s backed by code, what isn&apos;t visible on GitHub, and what the code shows that the resume leaves out.
        </PageHeader>
        <div>
          <ResumeChecker initialUsername={parsed?.success ? parsed.data : ""} />
        </div>
      </AppShell>
    </>
  );
}

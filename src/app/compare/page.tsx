import type { Metadata } from "next";
import { Comparer } from "@/components/compare/comparer";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { requireSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";

export const metadata: Metadata = { title: "Compare developers", robots: { index: false } };

function param(value: string | string[] | undefined): string {
  const parsed = githubUsernameSchema.safeParse(typeof value === "string" ? value : "");
  return parsed.success ? parsed.data : "";
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ a?: string | string[]; b?: string | string[] }> }) {
  await requireSessionUser();
  const { a, b } = await searchParams;

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Side by side</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">Compare two developers</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Both profiles are scored by the same deterministic engine. Switch the role to see how each one fits a frontend, backend, or ML position.
        </p>
        <div className="mt-8">
          <Comparer initialA={param(a)} initialB={param(b)} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

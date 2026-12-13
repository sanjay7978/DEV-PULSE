import { ArrowRight, RefreshCw, UserSearch } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { QuoteCard } from "@/components/roast/quote-card";
import { AppShell } from "@/components/shell/app-shell";
import { getStoredReport } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { lineFor, roastImagePath, roastPath } from "@/lib/roast";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

type Params = Promise<{ username: string }>;
type Search = Promise<{ mode?: string | string[]; n?: string | string[] }>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const loadReport = cache(async (raw: string) => {
  const parsed = githubUsernameSchema.safeParse(decodeParam(raw));
  if (!parsed.success) return { username: null, report: null };
  return { username: parsed.data, report: await getStoredReport(parsed.data) };
});

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const { report } = await loadReport((await params).username);
  const robots = { index: false, follow: false };
  if (!report) return { title: "Roast not found", robots };
  const query = await searchParams;
  const { line, mode, n } = lineFor(report, first(query.mode), first(query.n));
  const title = `${mode === "roast" ? "A roast" : "A toast"} for @${report.profile.username}`;
  const image = { url: roastImagePath(report.profile.username, mode, n), width: 1200, height: 630, alt: line.text };
  return {
    title,
    description: line.text,
    robots,
    openGraph: { title: `${title} · DevPulse`, description: line.text, type: "profile", images: [image] },
    twitter: { card: "summary_large_image", title: `${title} · DevPulse`, description: line.text, images: [image.url] },
  };
}

/** One Roast or toast line with its receipts, from the stored report. Works without JavaScript. */
export default async function RoastPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { username, report } = await loadReport((await params).username);
  if (!username) notFound();
  if (!report) redirect(`/report/${encodeURIComponent(username.toLowerCase())}`);
  const query = await searchParams;
  const { line, mode, n, total } = lineFor(report, first(query.mode), first(query.n));
  const user = await getSessionUser();
  const slug = report.profile.username.toLowerCase();
  const urls = new Map(report.projects.map((project) => [project.name, project.url]));
  const other = mode === "roast" ? "toast" : "roast";

  return (
    <AppShell user={user}>
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
        <h1 className="font-display text-3xl tracking-tight">
          @{report.profile.username}&apos;s {mode}
        </h1>
        <p className="mt-1 text-sm text-subtle-foreground">
          {n} of {total}
        </p>
        <QuoteCard line={line} username={report.profile.username} className="mt-3">
          {line.repos.length > 0 && (
            <span className="mt-3 flex flex-wrap gap-2">
              {line.repos.map((repo) => {
                const url = urls.get(repo);
                return url ? (
                  <a key={repo} href={url} target="_blank" rel="noreferrer" className="max-w-[16rem] truncate rounded-full border border-white/15 px-2.5 py-0.5 font-mono text-xs hover:border-white/40">
                    {repo}
                  </a>
                ) : (
                  <span key={repo} className="max-w-[16rem] truncate rounded-full border border-white/15 px-2.5 py-0.5 font-mono text-xs">
                    {repo}
                  </span>
                );
              })}
            </span>
          )}
        </QuoteCard>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          {total > 1 && (
            <Link href={roastPath(slug, mode, (n % total) + 1)} className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-semibold text-primary-foreground hover:opacity-90" data-testid="roast-page-next">
              <RefreshCw aria-hidden="true" className="size-4" />
              Another one
            </Link>
          )}
          <Link href={roastPath(slug, other, 1)} className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted" data-testid="roast-page-flip">
            {mode === "roast" ? "Toast instead" : "Roast instead"}
          </Link>
          <Link href={`/report/${slug}`} className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted">
            Full report
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
          <Link href="/dashboard" className="ml-auto inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium text-accent hover:underline">
            <UserSearch aria-hidden="true" className="size-4" />
            Roast someone else
          </Link>
        </div>
        <p className="mt-6 text-xs leading-5 text-subtle-foreground">
          Every line comes from a rule over the numbers in this DevPulse report: no AI, nothing made up, and it only teases the code. Toasts count only original repos
          the developer mostly wrote and technologies found in real dependencies or config.
        </p>
      </div>
    </AppShell>
  );
}

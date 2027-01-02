import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { CardButton } from "@/components/card/card-button";
import { CardReveal } from "@/components/card/card-reveal";
import { HoloCard } from "@/components/card/holo-card";
import { AppShell } from "@/components/shell/app-shell";
import { getStoredReport } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { buildConstellation } from "@/lib/constellation";
import { devCard, LEGENDARY_PRACTICE_REPOS } from "@/lib/dev-card";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

type Params = Promise<{ username: string }>;

const loadReport = cache(async (raw: string) => {
  const parsed = githubUsernameSchema.safeParse(decodeParam(raw));
  if (!parsed.success) return { username: null, report: null };
  return { username: parsed.data, report: await getStoredReport(parsed.data) };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { report } = await loadReport((await params).username);
  const robots = { index: false, follow: false };
  if (!report) return { title: "Card not found", robots };
  const card = devCard(report);
  const title = `${card.name}'s developer card`;
  const description = `${card.rarity.label} · ${card.score}/100. ${card.role}, ${card.archetype}. Every stat comes from public GitHub code.`;
  return {
    title,
    description,
    robots,
    openGraph: { title: `${title} · DevPulse`, description, type: "profile" },
    twitter: { card: "summary_large_image", title: `${title} · DevPulse`, description },
  };
}

/** A shareable link to someone's developer card; the pack opens on arrival. */
export default async function CardPage({ params }: { params: Params }) {
  const { username, report } = await loadReport((await params).username);
  if (!username) notFound();
  if (!report) redirect(`/report/${encodeURIComponent(username.toLowerCase())}`);
  const user = await getSessionUser();
  const card = devCard(report);
  const sky = buildConstellation(report, { width: 640, height: 360 });
  const slug = report.profile.username.toLowerCase();

  return (
    <>
      <AppShell user={user}>
        <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,26rem)_1fr]">
          <div className="mx-auto w-full max-w-[26rem]">
            <HoloCard card={card} sky={sky} id="card-page" flippable />
          </div>
          <div>
            <p className="font-mono text-xs text-subtle-foreground">{slug} / card</p>
            <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{card.name}&apos;s developer card</h1>
            <p className="mt-4 text-lg text-muted-foreground">
              <span className="font-semibold text-foreground">{card.rarity.label}</span> · {card.rarity.reason}.
            </p>
            <ul className="mt-6 space-y-2 text-sm text-muted-foreground">
              <li>The five stats are the score&apos;s categories, as a share of each one&apos;s maximum.</li>
              <li>Abilities are the technologies proven in the most repos: manifests and configs, never README keywords.</li>
              <li>Legendary needs a 90+ score and tests with CI in {LEGENDARY_PRACTICE_REPOS} original repos.</li>
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <CardButton label="Open the pack" />
              <Link href={`/report/${slug}`} className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                See the full report
              </Link>
            </div>
          </div>
        </section>
      </AppShell>
      <CardReveal card={card} sky={sky} id="card-share" imageUrl={`/api/card/${slug}`} shareUrl={`/report/${slug}/card`} yearUrl={`/report/${slug}/story`} autoOpen />
    </>
  );
}

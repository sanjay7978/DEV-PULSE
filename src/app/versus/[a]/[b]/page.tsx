import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { Arena } from "@/components/versus/arena";
import { getSessionUser } from "@/lib/auth";
import { buildConstellation } from "@/lib/constellation";
import { versusPath } from "@/lib/versus";
import { loadBattle } from "@/lib/versus-battle";

type Params = Promise<{ a: string; b: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { a, b } = await params;
  const battle = await loadBattle(a, b);
  const robots = { index: false, follow: false };
  if (battle.status !== "ok") return { title: "Versus", robots };
  const [fa, fb] = battle.result.fighters;
  const title = `@${fa.username} vs @${fb.username}`;
  const description = battle.result.summary;
  return {
    title,
    description,
    robots,
    openGraph: {
      title: `${title} · DevPulse Versus`,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} · DevPulse Versus`,
      description,
    },
  };
}

/** A battle between two stored reports: six rounds, played out on arrival. */
export default async function VersusBattlePage({ params }: { params: Params }) {
  const { a, b } = await params;
  const battle = await loadBattle(a, b);
  if (battle.status === "invalid") notFound();
  if (battle.status === "missing") redirect(`/compare?mode=battle&a=${encodeURIComponent(battle.a)}&b=${encodeURIComponent(battle.b)}`);
  // One canonical, lower-case URL per battle.
  const canonical = versusPath(battle.a, battle.b);
  if (decodeURIComponent(`/versus/${a}/${b}`) !== canonical) redirect(canonical);

  const user = await getSessionUser();
  const skies = [buildConstellation(battle.reportA, { width: 640, height: 360 }), buildConstellation(battle.reportB, { width: 640, height: 360 })] as const;
  const [fa, fb] = battle.result.fighters;

  return (
    <AppShell user={user}>
      <PageHeader icon="versus" path={`versus / ${fa.slug} / ${fb.slug}`} title={`@${fa.username} vs @${fb.username}`}>
        Six rounds, each decided by what the code proves: score categories, own original repos, technologies found in manifests, the real calendar and achievements.
      </PageHeader>
      <Arena result={battle.result} skies={[skies[0], skies[1]]} />
    </AppShell>
  );
}

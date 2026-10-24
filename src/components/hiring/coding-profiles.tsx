"use client";

import { ExternalLink, RefreshCw, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type CodeforcesFacts, type CompetitiveScore, type LeetCodeFacts, problemSolving } from "@/engine/competitive";
import { type CodingPlatform, PLATFORM_LABELS, profileUrl } from "@/lib/coding-handles";
import { codingProfileResponseSchema } from "@/lib/coding-schemas";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";

interface Props {
  leetcode: { handle: string; facts: LeetCodeFacts | null } | null;
  codeforces: { handle: string; facts: CodeforcesFacts | null } | null;
}

/** LeetCode + Codeforces evidence for one candidate: the problem-solving dimension, each platform's facts, and the points behind its score. */
export function CodingProfiles({ leetcode, codeforces }: Props) {
  const result = problemSolving(leetcode?.facts ?? null, codeforces?.facts ?? null);

  if (!leetcode && !codeforces) {
    return <p className="text-sm text-muted-foreground">Not assessed. Add a LeetCode username or Codeforces handle in Details to see problem-solving evidence.</p>;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm" data-testid="problem-solving-summary">
        {result.score !== null && result.basis ? (
          <>
            <span className="font-mono text-lg font-semibold">{result.score}</span>
            <span className="text-muted-foreground">/100 problem solving, from {PLATFORM_LABELS[result.basis]}</span>
            {result.leetcode && result.codeforces && <span className="text-muted-foreground"> (the stronger of the two platforms)</span>}
          </>
        ) : (
          <span className="text-muted-foreground">Not assessed yet: fetch the linked {leetcode && codeforces ? "profiles" : "profile"} below.</span>
        )}
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {leetcode && (
          <PlatformCard platform="leetcode" handle={leetcode.handle} fetchedAt={leetcode.facts?.fetchedAt ?? null} score={result.leetcode}>
            {leetcode.facts && <LeetCodeDetails facts={leetcode.facts} />}
          </PlatformCard>
        )}
        {codeforces && (
          <PlatformCard platform="codeforces" handle={codeforces.handle} fetchedAt={codeforces.facts?.fetchedAt ?? null} score={result.codeforces}>
            {codeforces.facts && <CodeforcesDetails facts={codeforces.facts} />}
          </PlatformCard>
        )}
      </div>
    </div>
  );
}

function PlatformCard({ platform, handle, fetchedAt, score, children }: { platform: CodingPlatform; handle: string; fetchedAt: string | null; score: CompetitiveScore | null; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchProfile() {
    setPending(true);
    setError(null);
    try {
      await hireRequest("/api/coding-profiles", { method: "POST", body: { platform, handle }, schema: codingProfileResponseSchema });
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="p-5" data-testid={`coding-${platform}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-medium">
            {PLATFORM_LABELS[platform]}{" "}
            <a href={profileUrl(platform, handle)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-normal text-muted-foreground hover:text-foreground">
              {handle}
              <ExternalLink aria-hidden="true" className="size-3" />
              <span className="sr-only">(opens {PLATFORM_LABELS[platform]})</span>
            </a>
          </h4>
          <p className="text-xs text-subtle-foreground">
            {fetchedAt ? `Updated ${timeAgo(new Date(fetchedAt))}` : "Not fetched yet"}
            {platform === "leetcode" && " · unofficial public data"}
          </p>
        </div>
        {score && (
          <p className="font-mono text-2xl font-semibold" aria-label={`${PLATFORM_LABELS[platform]} score ${score.score} out of 100`}>
            {score.score}
            <span className="text-sm font-normal text-muted-foreground">/100</span>
          </p>
        )}
      </div>

      {children}

      {score && score.flags.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {score.flags.map((flag) => (
            <li key={flag} className="flex items-start gap-2 text-xs text-warning">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {flag}
            </li>
          ))}
        </ul>
      )}

      {score && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">How the {score.score} is calculated</summary>
          <ul className="mt-2 space-y-2">
            {score.signals.map((item) => (
              <li key={item.id}>
                <div className="flex justify-between gap-2">
                  <span>{item.label}</span>
                  <span className="font-mono text-xs">
                    {item.points}/{item.max}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{item.evidence}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {error && <Alert className="mt-4">{error}</Alert>}
      <Button variant={fetchedAt ? "ghost" : "default"} size="sm" className="mt-4" onClick={fetchProfile} disabled={pending}>
        <RefreshCw aria-hidden="true" className={cn("size-3.5", pending && "animate-spin")} />
        {pending ? "Fetching…" : fetchedAt ? "Refresh" : `Fetch ${PLATFORM_LABELS[platform]} profile`}
      </Button>
    </Card>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm">
        {value}
        {hint && <span className="ml-1 font-sans text-xs text-muted-foreground">{hint}</span>}
      </dd>
    </div>
  );
}

function Bars({ items }: { items: Array<{ label: string; value: number; className: string }> }) {
  const sum = items.reduce((acc, item) => acc + item.value, 0);
  if (sum === 0) return null;
  return (
    <div className="mt-4">
      <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        {items.map((item) => (
          <div key={item.label} className={item.className} style={{ width: `${(item.value / sum) * 100}%` }} />
        ))}
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
        {items.map((item) => (
          <span key={item.label}>
            {item.label} <span className="font-mono text-foreground">{item.value}</span>
          </span>
        ))}
      </p>
    </div>
  );
}

function Chips({ title, items }: { title: string; items: Array<{ name: string; count: number }> }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-4">
      <p className="text-xs text-muted-foreground">{title}</p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li key={item.name} className="rounded-md bg-muted px-1.5 py-0.5 text-xs">
            {item.name} <span className="font-mono text-muted-foreground">{item.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LeetCodeDetails({ facts }: { facts: LeetCodeFacts }) {
  const { easy, medium, hard } = facts.solved;
  return (
    <>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="Solved" value={(easy + medium + hard).toLocaleString("en-US")} />
        <Stat label="Contest rating" value={facts.contest ? String(facts.contest.rating) : "–"} hint={facts.contest ? `${facts.contest.attended} contests` : undefined} />
        <Stat label="Active days" value={String(facts.activity.activeDays)} hint="past year" />
      </dl>
      <Bars
        items={[
          { label: "Easy", value: easy, className: "bg-primary/50" },
          { label: "Medium", value: medium, className: "bg-warning" },
          { label: "Hard", value: hard, className: "bg-danger" },
        ]}
      />
      <Chips title="Most-practiced topics" items={facts.topics.slice(0, 8).map((topic) => ({ name: topic.name, count: topic.solved }))} />
    </>
  );
}

const CF_BANDS: Array<{ label: string; min: number; max: number; className: string }> = [
  { label: "Under 1200 or unrated", min: 0, max: 1199, className: "bg-primary/50" },
  { label: "1200–1599", min: 1200, max: 1599, className: "bg-primary" },
  { label: "1600–1999", min: 1600, max: 1999, className: "bg-warning" },
  { label: "2000+", min: 2000, max: Number.POSITIVE_INFINITY, className: "bg-danger" },
];

function CodeforcesDetails({ facts }: { facts: CodeforcesFacts }) {
  return (
    <>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="Rating" value={facts.rating !== null ? String(facts.rating) : "–"} hint={facts.maxRating !== null ? `max ${facts.maxRating}` : undefined} />
        <Stat label="Contests" value={String(facts.contests)} />
        <Stat label="Solved" value={facts.solved.toLocaleString("en-US")} hint={`${facts.activity.solvedLastYear} this year`} />
      </dl>
      {facts.rank && <p className="mt-2 text-xs capitalize text-muted-foreground">{facts.rank}{facts.maxRank && facts.maxRank !== facts.rank ? ` (peak: ${facts.maxRank})` : ""}</p>}
      <Bars
        items={CF_BANDS.map((band) => ({
          label: band.label,
          value: facts.solvedByRating.filter((row) => row.rating >= band.min && row.rating <= band.max).reduce((sum, row) => sum + row.count, 0),
          className: band.className,
        }))}
      />
      <Chips title="Most-solved tags" items={facts.topTags.slice(0, 8)} />
    </>
  );
}

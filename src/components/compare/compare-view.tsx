"use client";

import Image from "next/image";
import Link from "next/link";
import { Swords } from "lucide-react";
import { useState } from "react";
import { ROLE_IDS, ROLE_PRESETS, type RoleId, scoreForRole } from "@/engine/roles";
import type { AnalysisResult } from "@/types";
import { ScoreGauge, scoreBand } from "@/components/report/score-gauge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { topProgrammingLanguages } from "@/lib/languages";
import { cn } from "@/lib/utils";
import { versusPath } from "@/lib/versus";

function strongTech(result: AnalysisResult): Set<string> {
  return new Set(result.technologies.filter((technology) => technology.strength === "strong" && technology.category !== "language").map((technology) => technology.name));
}

function Bar({ value, max, highlight }: { value: number; max: number; highlight: boolean }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <div className={cn("h-full rounded-full", highlight ? "bg-primary" : "bg-border-strong")} style={{ width: `${max > 0 ? (value / max) * 100 : 0}%` }} />
    </div>
  );
}

/** Side-by-side view of two analyses, scored under the same role weighting. */
export function CompareView({ a, b }: { a: AnalysisResult; b: AnalysisResult }) {
  const [role, setRole] = useState<RoleId>("general");
  const scores = [a, b].map((result) => scoreForRole({ categories: result.scoring.categories, skillCoverage: result.skillCoverage }, role));
  const people = [a, b];

  const techA = strongTech(a);
  const techB = strongTech(b);
  const shared = [...techA].filter((name) => techB.has(name)).sort();
  const onlyA = [...techA].filter((name) => !techB.has(name)).sort();
  const onlyB = [...techB].filter((name) => !techA.has(name)).sort();

  const rows = scores[0].components.map((component, index) => ({
    label: component.label,
    max: component.max,
    values: [component.score, scores[1].components[index]?.score ?? 0],
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="radiogroup" aria-label="Compare for role" className="flex w-full max-w-sm rounded-md border border-border bg-card p-0.5 text-xs">
        {ROLE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={role === id}
            onClick={() => setRole(id)}
            className={cn("flex-1 rounded px-2 py-1.5 font-medium transition-colors", role === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
          >
            {ROLE_PRESETS[id].label}
          </button>
        ))}
      </div>
        <Button asChild size="sm" data-testid="battle-button">
          <Link href={versusPath(a.profile.username, b.profile.username)}>
            <Swords aria-hidden="true" className="size-4" />
            Watch them battle
          </Link>
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {people.map((person, index) => (
          <Card key={person.profile.username} className="flex flex-col items-center gap-3 p-6 text-center">
            <Image src={person.profile.avatarUrl} alt="" width={56} height={56} className="size-14 rounded-lg border border-border bg-muted" />
            <div>
              <h2 className="font-display text-3xl">{person.profile.name ?? person.profile.username}</h2>
              <Link href={`/report/${person.profile.username.toLowerCase()}`} className="font-mono text-sm text-muted-foreground hover:text-primary">
                @{person.profile.username} · full report
              </Link>
            </div>
            <ScoreGauge score={scores[index].score} size={140} />
            <p className="text-sm font-medium">{scoreBand(scores[index].score)}</p>
            <p className="text-xs text-muted-foreground">
              {person.repoStats.original} original repos · {topProgrammingLanguages(person).join(", ") || "no languages"}
            </p>
          </Card>
        ))}
      </div>

      <Card className="p-6">
        <h2 className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Category by category · {ROLE_PRESETS[role].label}</h2>
        <table className="w-full text-sm">
          <caption className="sr-only">Score components for both developers under the {ROLE_PRESETS[role].label} weighting</caption>
          <thead>
            <tr className="text-left text-xs text-subtle-foreground">
              <th scope="col" className="pb-2 font-normal">Component</th>
              <th scope="col" className="pb-2 font-normal">@{a.profile.username}</th>
              <th scope="col" className="pb-2 font-normal">@{b.profile.username}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="py-3 pr-4 text-left font-medium">
                  {row.label}
                  <span className="ml-1 font-mono text-xs font-normal text-subtle-foreground">/{row.max}</span>
                </th>
                {row.values.map((value, index) => {
                  const best = value > row.values[1 - index];
                  return (
                    <td key={index} className="w-[38%] py-3 pr-4">
                      <div className="flex items-center gap-3">
                        <span className={cn("w-10 font-mono tabular-nums", best && "text-primary")}>{value}</span>
                        <Bar value={value} max={row.max} highlight={best} />
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Code-backed technologies</h2>
        <div className="grid gap-6 md:grid-cols-3">
          {[
            [`Only @${a.profile.username}`, onlyA],
            ["Both", shared],
            [`Only @${b.profile.username}`, onlyB],
          ].map(([label, names]) => (
            <div key={label as string}>
              <h3 className="text-sm font-semibold">{label as string}</h3>
              <p className="mt-2 flex flex-wrap gap-1.5">
                {(names as string[]).length > 0 ? (names as string[]).map((name) => <Badge key={name} variant={label === "Both" ? "accent" : "default"}>{name}</Badge>) : <span className="text-sm text-muted-foreground">None</span>}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        {people.map((person) => (
          <Card key={person.profile.username} className="p-6">
            <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Strengths · @{person.profile.username}</h2>
            <ul className="space-y-3 text-sm">
              {person.insights.strengths.map((strength) => (
                <li key={strength.text}>
                  {strength.text}
                  <span className="mt-0.5 block font-mono text-xs text-subtle-foreground">{strength.repos.join(" · ")}</span>
                </li>
              ))}
              {person.insights.strengths.length === 0 && <li className="text-muted-foreground">No strengths with enough public evidence.</li>}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

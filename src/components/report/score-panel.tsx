"use client";

import { useState } from "react";
import { isRoleId, ROLE_IDS, ROLE_PRESETS, type RoleId, scoreForRole } from "@/engine/roles";
import type { AnalysisResult } from "@/types";
import { cn } from "@/lib/utils";
import { ScoreGauge, scoreBand } from "./score-gauge";

interface ScorePanelProps {
  result: AnalysisResult;
  initialRole?: RoleId;
  /** Mirror the selected role in the URL (?role=) so share links keep it. Off for the static demo. */
  syncUrl?: boolean;
}

/** Score gauge with a role selector that re-weights the score in the browser. */
export function ScorePanel({ result, initialRole = "general", syncUrl = true }: ScorePanelProps) {
  const [role, setRole] = useState<RoleId>(initialRole);
  const roleScore = scoreForRole({ categories: result.scoring.categories, skillCoverage: result.skillCoverage }, role);
  const preset = ROLE_PRESETS[role];

  function select(next: string) {
    if (!isRoleId(next)) return;
    setRole(next);
    if (syncUrl) {
      const url = new URL(window.location.href);
      if (next === "general") url.searchParams.delete("role");
      else url.searchParams.set("role", next);
      window.history.replaceState(null, "", url);
    }
  }

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div role="radiogroup" aria-label="Score for role" className="flex w-full max-w-xs rounded-md border border-border bg-card p-0.5 text-xs" data-print-hide>
        {ROLE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={role === id}
            onClick={() => select(id)}
            className={cn(
              "flex-1 rounded px-2 py-1.5 font-medium transition-colors",
              role === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {ROLE_PRESETS[id].label}
          </button>
        ))}
      </div>

      <ScoreGauge score={roleScore.score} />
      <p className="text-center text-sm font-medium">{scoreBand(roleScore.score)}</p>

      {role === "general" ? (
        <p className="max-w-[16rem] text-center text-xs text-muted-foreground">Deterministic score from public GitHub data. No AI is involved in the number.</p>
      ) : (
        <div className="w-full max-w-xs text-xs" aria-live="polite">
          <p className="text-center text-muted-foreground">
            {preset.description} General score: <span className="font-mono text-foreground">{result.score}</span>.
          </p>
          <dl className="mt-3 space-y-1 border-t border-border pt-3">
            {roleScore.components.map((component) => (
              <div key={component.id} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{component.label}</dt>
                <dd className="font-mono tabular-nums">
                  {component.score}
                  <span className="text-subtle-foreground">/{component.max}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

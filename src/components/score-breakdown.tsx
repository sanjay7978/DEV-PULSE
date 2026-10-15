import { ChevronDown } from "lucide-react";
import type { CategoryScoreDto } from "@/types";
import { ScoreInfoHoverCard } from "@/components/score-info-hover-card";

const CATEGORY_DESCRIPTIONS: Record<CategoryScoreDto["id"], string> = {
  repositoryQuality: "Substantive READMEs, setup docs, deployed demos, licenses, and repository metadata.",
  projectComplexity: "Applications that combine several layers (auth, database, APIs, realtime, payments, AI), detected from dependencies.",
  skillDiversity: "Engineering areas and distinct technologies backed by code (dependencies, configs, language stats).",
  activity: "Weeks with contributions over the last year, recency, and projects with sustained commit history.",
  engineeringPractices: "Automated tests, CI workflows that run, static typing, and containerization.",
};

/** Per-category score with an expandable list of the signals and repos behind every point. */
export function ScoreBreakdown({ categories }: { categories: CategoryScoreDto[] }) {
  return (
    <dl className="mt-7 space-y-3.5">
      {categories.map((category) => (
        <div key={category.id}>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
            <dt>
              <ScoreInfoHoverCard title={category.label} description={CATEGORY_DESCRIPTIONS[category.id]} />
            </dt>
            <dd className="tabular-nums text-slate-500">
              {category.score}/{category.max}
            </dd>
          </div>
          <div
            role="progressbar"
            aria-label={category.label}
            aria-valuemin={0}
            aria-valuemax={category.max}
            aria-valuenow={category.score}
            className="h-1.5 overflow-hidden rounded-full bg-slate-800"
          >
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${(category.score / category.max) * 100}%` }} />
          </div>
          <details className="group mt-2">
            <summary className="flex cursor-pointer list-none items-center gap-1 rounded-sm text-xs text-slate-500 outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-open:rotate-180" />
              Show evidence
            </summary>
            <ul className="mt-2 space-y-2.5 border-l border-border pl-3">
              {category.signals.map((signal) => (
                <li key={signal.id} className="text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="font-medium text-slate-300">{signal.label}</span>
                    <span className="tabular-nums text-slate-500">
                      {signal.points}/{signal.maxPoints}
                    </span>
                  </div>
                  {signal.evidence.length > 0 ? (
                    <ul className="mt-1 space-y-0.5 text-slate-500">
                      {signal.evidence.slice(0, 5).map((item, index) => (
                        <li key={`${item.repo}-${index}`}>
                          {item.repo !== "(profile)" && <span className="font-mono text-slate-400">{item.repo}</span>}
                          {item.repo !== "(profile)" && " · "}
                          {item.detail}
                        </li>
                      ))}
                      {signal.evidence.length > 5 && <li>+{signal.evidence.length - 5} more</li>}
                    </ul>
                  ) : (
                    <p className="mt-1 text-slate-600">No evidence found</p>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </div>
      ))}
    </dl>
  );
}

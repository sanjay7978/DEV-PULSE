import { ChevronDown } from "lucide-react";
import type { ProofClaim } from "@/lib/proof";
import type { CategoryScoreDto } from "@/types";
import { ProofButton, type ProofTarget } from "./proof/proof-context";

/** Signals proven by specific files; technology-based signals show the repo's code proofs. */
const SIGNAL_CLAIMS: Record<string, ProofClaim> = { tests: { kind: "tests" }, ci: { kind: "ci" }, "type-safety": { kind: "types" }, containers: { kind: "containers" } };
const CODE_CATEGORIES = new Set<CategoryScoreDto["id"]>(["projectComplexity", "skillDiversity"]);

function proofTarget(category: CategoryScoreDto["id"], signal: string, repo: string): ProofTarget | null {
  if (SIGNAL_CLAIMS[signal]) return { repo, claim: SIGNAL_CLAIMS[signal] };
  return CODE_CATEGORIES.has(category) ? { repo } : null;
}

const CATEGORY_DESCRIPTIONS: Record<CategoryScoreDto["id"], string> = {
  repositoryQuality: "READMEs with real content, setup docs, deployed demos, licenses, descriptions.",
  projectComplexity: "Apps combining auth, databases, APIs, realtime, payments, or AI, detected from dependencies.",
  skillDiversity: "Engineering areas and distinct technologies backed by code.",
  activity: "Weeks with contributions in the last year, the longest run of active weeks, recency, and projects kept going for months.",
  engineeringPractices: "Tests with real test cases, CI that passes, static typing, containers, descriptive commit messages, releases and closed issues.",
  collaboration: "Pull requests merged into other people's repositories, and stars and forks from others.",
};

/** Category bars, each with an expandable list of the signals and repos behind every point. */
export function ScoreBreakdown({ categories, owner }: { categories: CategoryScoreDto[]; owner: string }) {
  return (
    <ul className="divide-y divide-border">
      {categories.map((category, index) => {
        const percent = Math.round((category.score / category.max) * 100);
        return (
          <li key={category.id} className="py-4 first:pt-0 last:pb-0">
            <details className="group">
              <summary className="cursor-pointer list-none rounded-md outline-offset-4 [&::-webkit-details-marker]:hidden">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    {category.label}
                    <ChevronDown aria-hidden="true" className="size-3.5 text-subtle-foreground transition-transform group-open:rotate-180" />
                  </span>
                  <span className="font-mono text-sm tabular-nums">
                    {category.score}
                    <span className="text-subtle-foreground">/{category.max}</span>
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className="bar-grow h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${percent}%`, animationDelay: `${index * 90}ms` }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {CATEGORY_DESCRIPTIONS[category.id]} <span className="text-primary group-open:hidden" data-print-hide>Show evidence</span>
                  <span className="hidden text-primary group-open:inline" data-print-hide>Hide evidence</span>
                </p>
              </summary>

              <ul className="mt-3 space-y-3 border-l-2 border-primary-soft pl-4">
                {category.signals.map((signal) => (
                  <li key={signal.id} className="text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="font-medium text-foreground">{signal.label}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {signal.points}/{signal.maxPoints}
                      </span>
                    </div>
                    {signal.evidence.length > 0 ? (
                      <ul className="mt-1 space-y-0.5 text-muted-foreground">
                        {signal.evidence.slice(0, 6).map((item, index) => (
                          <li key={`${item.repo}-${index}`} className="break-words">
                            {item.repo !== "(profile)" && (
                              <>
                                <a
                                  href={`https://github.com/${owner}/${item.repo}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono text-foreground underline decoration-border-strong underline-offset-2 hover:text-primary"
                                >
                                  {item.repo}
                                </a>
                                {" — "}
                              </>
                            )}
                            {item.detail}
                            {item.repo !== "(profile)" && proofTarget(category.id, signal.id, item.repo) && (
                              <ProofButton target={proofTarget(category.id, signal.id, item.repo)!} className="ml-1 align-middle" />
                            )}
                          </li>
                        ))}
                        {signal.evidence.length > 6 && <li className="text-subtle-foreground">+{signal.evidence.length - 6} more</li>}
                      </ul>
                    ) : (
                      <p className="mt-1 text-subtle-foreground">No evidence found.</p>
                    )}
                    {signal.notes && signal.notes.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-subtle-foreground" aria-label={`${signal.label}: not counted`} data-testid="signal-notes">
                        {signal.notes.slice(0, 4).map((item, index) => (
                          <li key={`${item.repo}-${index}`} className="break-words">
                            Not counted: {item.repo !== "(profile)" && <span className="font-mono">{item.repo}</span>}
                            {item.repo !== "(profile)" && " — "}
                            {item.detail}
                          </li>
                        ))}
                        {signal.notes.length > 4 && <li>+{signal.notes.length - 4} more not counted</li>}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

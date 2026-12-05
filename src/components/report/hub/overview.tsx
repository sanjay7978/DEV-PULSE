import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Reveal } from "@/components/ui/reveal";
import { improvementPlan } from "@/lib/improvement-plan";
import type { AnalysisResult } from "@/types";
import { FixPlan } from "../fix-plan";
import { NextSteps } from "../next-steps";
import { ScoreBreakdown } from "../score-breakdown";
import { ScoreHistory } from "../score-history";
import { ProofButton } from "../proof/proof-context";
import { type HubSectionProps, RepoLink, SectionLabel } from "./shared";

const SOURCE_LABELS: Record<AnalysisResult["insightsSource"], string> = {
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  rules: "DevPulse rules (no AI)",
};

/** Overview tab: AI insights, how the score was built, and progress with "Fix my profile" (or the estimated next steps on older reports). */
export function OverviewTab({ result, Section, Sub, history, recheck }: HubSectionProps & { history: boolean; recheck: boolean }) {
  const { profile, insights } = result;
  const owner = profile.username;
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Reveal>
          <Card className="h-full p-6 sm:p-8" data-print-avoid-break>
            <SectionLabel as={Section} index="01">
              Insights
            </SectionLabel>

            <Sub className="text-sm font-semibold">Demonstrated strengths</Sub>
            {insights.strengths.length > 0 ? (
              <ul className="mt-3 space-y-4">
                {insights.strengths.map((strength) => (
                  <li key={strength.text} className="flex gap-3">
                    <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
                    <div>
                      <p className="text-sm leading-6">{strength.text}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-xs text-subtle-foreground">Evidence</span>
                        {strength.repos.map((repo) => (
                          <span key={repo} className="inline-flex items-center gap-0.5">
                            <RepoLink owner={owner} repo={repo} />
                            <ProofButton target={{ repo }} label={`Show the code in ${repo}`} />
                          </span>
                        ))}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">No strengths with enough public evidence.</p>
            )}

            {insights.limitedEvidence.length > 0 && (
              <>
                <Sub className="mt-8 text-sm font-semibold">Limited public evidence</Sub>
                <p className="mt-1 text-xs text-muted-foreground">About what is visible on GitHub, not about ability.</p>
                <ul className="mt-3 space-y-2">
                  {insights.limitedEvidence.map((item) => (
                    <li key={item} className="flex gap-3 text-sm text-muted-foreground">
                      <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-warning" />
                      {item}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {insights.projectInsights && (
              <>
                <Sub className="mt-8 text-sm font-semibold">Project briefing</Sub>
                <p className="mt-2 whitespace-pre-line text-sm leading-7 text-muted-foreground">{insights.projectInsights}</p>
              </>
            )}

            {(insights.recommendedRoles.length > 0 || insights.profileAssessment) && (
              <div className="mt-8 rounded-lg border border-border bg-muted/60 p-4">
                {insights.profileAssessment && <p className="text-sm">{insights.profileAssessment}</p>}
                {insights.recommendedRoles.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-subtle-foreground">Suggested roles</span>
                    {insights.recommendedRoles.map((role) => (
                      <Badge key={role} variant="outline">
                        {role}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}

            <p className="mt-6 text-xs text-subtle-foreground">Written by {SOURCE_LABELS[result.insightsSource]}. Claims are checked against detected evidence before display.</p>
          </Card>
        </Reveal>

        <Reveal delay={80}>
          <Card className="h-full p-6" data-print-avoid-break>
            <SectionLabel as={Section} index="02">
              How the score was built
            </SectionLabel>
            <ScoreBreakdown categories={result.scoring.categories} owner={owner} />
          </Card>
        </Reveal>
      </div>

      <Reveal>
        <Card id="fix-plan" className="scroll-mt-24 p-6 sm:p-8" data-print-avoid-break data-testid="fix-plan-section">
          <SectionLabel as={Section} index="03">
            {result.fixPlan ? (history ? "Progress and fix my profile" : "Fix my profile") : history ? "Progress and next steps" : "Next steps to strengthen this profile"}
          </SectionLabel>
          <div className={history ? "grid gap-8 lg:grid-cols-[17rem_1fr]" : undefined}>
            {history && (
              <div className="lg:border-r lg:border-border lg:pr-8">
                <ScoreHistory
                  username={profile.username}
                  analyzedAt={result.meta.analyzedAt}
                  categoryLabels={Object.fromEntries(result.scoring.categories.map((category) => [category.id, category.label]))}
                />
              </div>
            )}
            <div>
              {result.fixPlan ? (
                <>
                  {history && <p className="mb-4 text-sm font-semibold">Fix my profile: the smallest changes that raise the score most</p>}
                  <FixPlan plan={result.fixPlan} username={owner} headingLevel={Sub} recheck={recheck} />
                </>
              ) : (
                <>
                  {history && <p className="mb-4 text-sm font-semibold">Next steps to strengthen this profile</p>}
                  <NextSteps actions={improvementPlan(result)} owner={owner} headingLevel={Sub} />
                  {recheck && (
                    <p className="mt-5 text-xs text-subtle-foreground" data-testid="fix-plan-fallback">
                      These gains are estimates. Re-analyze the profile to get &ldquo;Fix my profile&rdquo;: exact gains and a GitHub link for each change.
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </Card>
      </Reveal>
    </>
  );
}

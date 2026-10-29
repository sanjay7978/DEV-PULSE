import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Reveal } from "@/components/ui/reveal";
import { sortedLanguages } from "@/lib/languages";
import type { AnalysisResult } from "@/types";
import { LazySkillRadar } from "../lazy-skill-radar";
import { ProofButton } from "../proof/proof-context";
import { type HubSectionProps, SectionLabel } from "./shared";

const TECH_CATEGORY_LABELS: Record<keyof AnalysisResult["techByCategory"], string> = {
  frontend: "Frontend",
  backend: "Backend",
  database: "Data",
  devops: "DevOps",
  ai: "AI / ML",
  testing: "Testing",
};

/** Skills tab: coverage radar, languages, and the code-backed technology stack. */
export function SkillsTab({ result, Section, Sub }: HubSectionProps) {
  const languages = sortedLanguages(result.languageShare)
    .filter(([, share]) => share >= 1)
    .slice(0, 6);
  const mentionedOnly = result.technologies.filter((technology) => technology.strength === "weak");
  const techGroups = (Object.entries(result.techByCategory) as Array<[keyof AnalysisResult["techByCategory"], string[]]>).filter(([, names]) => names.length > 0);
  const hasActivityCalendar = !result.scoring.categories
    .find((category) => category.id === "activity")
    ?.signals.some((signal) => signal.evidence.some((item) => item.detail.includes("calendar unavailable")));

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <Reveal>
        <Card className="h-full p-6" data-print-avoid-break>
          <SectionLabel as={Section} index="04">
            Skill coverage
          </SectionLabel>
          <LazySkillRadar coverage={result.skillCoverage} />
          <p className="text-xs text-muted-foreground">Code-backed technologies per area; four or more counts as full coverage.</p>
          {languages.length > 0 && (
            <>
              <Sub className="mt-6 text-sm font-semibold">Languages</Sub>
              <ul className="mt-3 space-y-2">
                {languages.map(([language, share], index) => (
                  <li key={language} className="text-xs">
                    <div className="flex justify-between">
                      <span>{language}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">{share}%</span>
                    </div>
                    <div className="mt-1 h-1 rounded-full bg-muted" aria-hidden="true">
                      <div className="bar-grow h-full rounded-full bg-foreground/70" style={{ width: `${Math.max(2, share)}%`, animationDelay: `${index * 60}ms` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!hasActivityCalendar && <p className="mt-6 text-xs text-muted-foreground">This profile hides its contribution calendar, so activity was estimated from repository pushes.</p>}
        </Card>
      </Reveal>

      <Reveal delay={80}>
        <Card className="h-full p-6 sm:p-8" data-print-avoid-break>
          <SectionLabel as={Section} index="05">
            Technology stack
          </SectionLabel>
          {techGroups.length > 0 ? (
            <dl className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {techGroups.map(([category, names]) => (
                <div key={category}>
                  <dt className="text-sm font-semibold">{TECH_CATEGORY_LABELS[category]}</dt>
                  <dd className="mt-2 flex flex-wrap gap-1.5">
                    {names.map((name) => (
                      <Badge key={name} variant="accent" className="gap-1">
                        {name}
                        <ProofButton target={{ technology: name }} className="-mr-1 size-4" label={`Show the code that proves ${name}`} />
                      </Badge>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No technologies with code evidence (dependencies, config files, or CI) were detected.</p>
          )}
          {mentionedOnly.length > 0 && (
            <p className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Mentioned in READMEs or topics only, not scored: </span>
              {mentionedOnly.map((technology) => technology.name).join(", ")}
            </p>
          )}
        </Card>
      </Reveal>
    </div>
  );
}

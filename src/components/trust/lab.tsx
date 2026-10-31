"use client";

import { CircleCheck, CircleSlash, FlaskConical, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { CountUp } from "@/components/ui/count-up";
import { Input } from "@/components/ui/input";
import { ATTACKS, EMPTY_STATE, LAB_VERSION, type LabResult, type LabState, runLab } from "@/lib/trust-lab";
import { cn } from "@/lib/utils";

const SOURCE_LABELS: Record<string, string> = {
  dependency: "package.json",
  "config-file": "config file",
  workflow: "workflow",
  language: "language bytes",
  readme: "README",
  topic: "topic",
};

const CLASS_LABELS: Record<LabResult["classification"], string> = {
  original: "Original work",
  tutorial: "Tutorial or practice project",
  "low-authorship": "Mostly someone else's commits",
  fork: "Fork",
  empty: "Empty",
};

const FILE_TOGGLES: Array<{ key: "dockerfile" | "testsFolder" | "workflow" | "tsconfig"; label: string }> = [
  { key: "dockerfile", label: "Dockerfile" },
  { key: "testsFolder", label: "tests/" },
  { key: "workflow", label: ".github/workflows/ci.yml" },
  { key: "tsconfig", label: "tsconfig.json" },
];

const same = (a: LabState, b: LabState) => JSON.stringify(a) === JSON.stringify(b);

function summary(result: LabResult): string {
  if (result.weight === 0) return `${CLASS_LABELS[result.classification]}: nothing in it counts.`;
  const parts = [`${result.counted.length} counted`, `${result.mentioned.length} shown but not scored`];
  return `${parts.join(", ")}. ${result.delta >= 0 ? "+" : ""}${result.delta} points over an empty repo.`;
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: React.ReactNode }) {
  return (
    <label
      className={cn(
        "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-xs transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
        checked ? "border-primary bg-primary-soft text-foreground" : "border-border text-muted-foreground hover:border-border-strong",
      )}
    >
      <input type="checkbox" className="sr-only" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span aria-hidden="true" className={cn("size-2 rounded-full", checked ? "bg-primary" : "bg-border-strong")} />
      {children}
    </label>
  );
}

/** "Try to fool it": edit a fake repository and watch the real engine score it on every keystroke. */
export function Lab() {
  const [state, setState] = useState<LabState>(ATTACKS[0].state);
  const result = useMemo(() => runLab(state), [state]);
  const preset = ATTACKS.find((attack) => same(attack.state, state)) ?? null;
  const set = <K extends keyof LabState>(key: K, value: LabState[K]) => setState((current) => ({ ...current, [key]: value }));
  const verdict = preset ? preset.verdict(result, state) : summary(result);

  return (
    <div className="space-y-5" data-testid="trust-lab">
      <div role="group" aria-label="Attacks to try" className="flex flex-wrap gap-2">
        {ATTACKS.map((attack) => {
          const active = preset?.id === attack.id;
          return (
            <button
              key={attack.id}
              type="button"
              onClick={() => setState(attack.state)}
              aria-pressed={active}
              title={attack.idea}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                active ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:border-border-strong",
                attack.id === "real" && !active && "border-primary/60 text-primary",
              )}
            >
              {attack.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setState(EMPTY_STATE)}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <RotateCcw aria-hidden="true" className="size-3.5" />
          Start empty
        </button>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        {/* The fake repo. */}
        <form className="space-y-4 rounded-2xl border border-border bg-card p-5" onSubmit={(event) => event.preventDefault()} aria-label="Fake repository">
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-subtle-foreground">
            <FlaskConical aria-hidden="true" className="size-3.5" />
            Your fake repo{preset ? ` · ${preset.idea}` : ""}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lab-name" className="text-sm font-medium">
                Repository name
              </label>
              <Input id="lab-name" className="mt-1.5 font-mono" value={state.name} onChange={(event) => set("name", event.target.value)} spellCheck={false} />
            </div>
            <div>
              <label htmlFor="lab-topics" className="text-sm font-medium">
                Topics
              </label>
              <Input id="lab-topics" className="mt-1.5 font-mono" value={state.topics} onChange={(event) => set("topics", event.target.value)} placeholder="react, aws" spellCheck={false} />
            </div>
          </div>
          <div>
            <label htmlFor="lab-readme" className="text-sm font-medium">
              README.md
            </label>
            <textarea
              id="lab-readme"
              value={state.readme}
              onChange={(event) => set("readme", event.target.value)}
              rows={5}
              className="mt-1.5 w-full rounded-md border border-input bg-background p-3 font-mono text-xs outline-none focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lab-deps" className="text-sm font-medium">
                package.json dependencies
              </label>
              <textarea
                id="lab-deps"
                value={state.dependencies}
                onChange={(event) => set("dependencies", event.target.value)}
                rows={4}
                placeholder={"react\nexpress"}
                spellCheck={false}
                className="mt-1.5 w-full rounded-md border border-input bg-background p-3 font-mono text-xs outline-none focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="lab-test" className="text-sm font-medium">
                  npm test script
                </label>
                <Input id="lab-test" className="mt-1.5 font-mono text-xs" value={state.testScript} onChange={(event) => set("testScript", event.target.value)} placeholder="vitest run" spellCheck={false} />
              </div>
              <fieldset>
                <legend className="text-sm font-medium">Commits</legend>
                <div className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground">
                  <label htmlFor="lab-authored" className="sr-only">
                    Commits by you
                  </label>
                  <Input id="lab-authored" type="number" min={0} max={500} className="w-20" value={state.authoredCommits} onChange={(event) => set("authoredCommits", Number(event.target.value))} />
                  by you, of
                  <label htmlFor="lab-total" className="sr-only">
                    Total commits
                  </label>
                  <Input id="lab-total" type="number" min={1} max={500} className="w-20" value={state.totalCommits} onChange={(event) => set("totalCommits", Number(event.target.value))} />
                </div>
              </fieldset>
            </div>
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Files at the root</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {FILE_TOGGLES.map((toggle) => (
                <Toggle key={toggle.key} checked={state[toggle.key]} onChange={(value) => set(toggle.key, value)}>
                  {toggle.label}
                </Toggle>
              ))}
              <Toggle checked={state.fork} onChange={(value) => set("fork", value)}>
                It&apos;s a fork
              </Toggle>
            </div>
          </fieldset>
        </form>

        {/* The engine's verdict. */}
        <section aria-labelledby="lab-verdict" aria-live="polite" className="rounded-2xl border border-night-border bg-night p-5 text-night-foreground" data-testid="lab-verdict">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-night-muted">The engine says · v{LAB_VERSION}</p>
          <h3 id="lab-verdict" className="mt-3 font-display text-2xl leading-snug" data-testid="lab-verdict-text">
            {verdict}
          </h3>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="rounded-full border border-night-border px-2.5 py-1" data-testid="lab-class">
              {CLASS_LABELS[result.classification]}
            </span>
            <span className="text-night-muted">
              counts at <span className="font-semibold text-night-foreground">{Math.round(result.weight * 100)}%</span>
            </span>
            <span className={cn("ml-auto font-display text-3xl tabular-nums", result.delta > 0 ? "text-[var(--star-1)]" : "text-night-muted")} data-testid="lab-delta">
              <CountUp value={result.delta} format={(value) => `${value > 0 ? "+" : ""}${value}`} /> pts
            </span>
          </div>
          {result.reasons.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs text-night-muted">
              {result.reasons.map((reason) => (
                <li key={reason}>· {reason}</li>
              ))}
            </ul>
          )}

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-[var(--star-1)]">
                <CircleCheck aria-hidden="true" className="size-3.5" />
                Counted · {result.counted.length}
              </p>
              <ul className="mt-2 space-y-1 text-sm" data-testid="lab-counted">
                {result.counted.length === 0 && <li className="text-night-muted">Nothing</li>}
                {result.counted.map((item) => (
                  <li key={item.name} className="rise-in flex justify-between gap-2">
                    <span>{item.name}</span>
                    <span className="font-mono text-xs text-night-muted">{SOURCE_LABELS[item.source]}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-night-muted">
                <CircleSlash aria-hidden="true" className="size-3.5" />
                Shown, never scored · {result.mentioned.length}
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5 text-xs" data-testid="lab-mentioned">
                {result.mentioned.length === 0 && <li className="text-night-muted">Nothing</li>}
                {result.mentioned.map((item) => (
                  <li key={item.name} className="rounded border border-night-border px-1.5 py-0.5 text-night-muted line-through decoration-[var(--star-4)]/70">
                    {item.name}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-5">
            <p className="text-xs font-medium uppercase tracking-wider text-night-muted">Engineering practices</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {result.practices.map((practice) => (
                <li key={practice.id} className="text-sm" data-testid="lab-practice" data-practice={practice.id}>
                  <div className="flex justify-between gap-2">
                    <span className={practice.points > 0 ? "" : "text-night-muted"}>{practice.label}</span>
                    <span className="font-mono text-xs tabular-nums text-night-muted">
                      {practice.points}/{practice.maxPoints}
                    </span>
                  </div>
                  <div className="mt-1 h-1 rounded-full bg-night-border">
                    <div className="h-full rounded-full bg-[var(--star-1)] transition-[width] duration-500" style={{ width: `${(practice.points / practice.maxPoints) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}

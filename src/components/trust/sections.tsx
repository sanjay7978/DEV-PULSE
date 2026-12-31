import Link from "next/link";
import { CircleCheck, ExternalLink, ShieldOff } from "lucide-react";
import type { EvalCard } from "@/lib/eval-summary";
import type { AnalysisResult } from "@/lib/schemas";
import { GUARDRAILS, NEVER_STORED, NO_AI, type RetentionRow, REPO_URL, sourceUrl } from "@/lib/trust";

export function SectionHeading({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="max-w-3xl">
      <p className="text-sm font-medium text-primary">{eyebrow}</p>
      <h2 id={id} className="mt-2 font-display text-3xl sm:text-4xl">
        {title}
      </h2>
      {children && <div className="mt-3 text-muted-foreground">{children}</div>}
    </div>
  );
}

/** The score's five categories and their signals, from the engine's own output on the sample profile. */
export function ScoreAnatomy({ categories }: { categories: AnalysisResult["scoring"]["categories"] }) {
  const total = categories.reduce((sum, category) => sum + category.max, 0);
  return (
    <div className="space-y-3" data-testid="score-anatomy">
      <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
        {categories.map((category, index) => (
          <div key={category.id} style={{ width: `${(category.max / total) * 100}%`, background: `var(--star-${(index % 5) + 1})` }} />
        ))}
      </div>
      {categories.map((category, index) => (
        <details key={category.id} className="group rounded-xl border border-border bg-card px-4 py-3 open:pb-4">
          <summary className="flex cursor-pointer list-none items-center gap-3">
            <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: `var(--star-${(index % 5) + 1})` }} />
            <span className="font-medium">{category.label}</span>
            <span className="text-xs text-muted-foreground">{category.signals.length} signals</span>
            <span className="ml-auto font-mono text-sm tabular-nums">{category.max} pts</span>
          </summary>
          <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {category.signals.map((signal) => (
              <li key={signal.id} className="flex justify-between gap-3">
                <span className="text-muted-foreground">{signal.label}</span>
                <span className="font-mono text-xs tabular-nums text-subtle-foreground">up to {signal.maxPoints}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

export function Guardrails() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2" data-testid="guardrails">
        {GUARDRAILS.map((guardrail) => (
          <article key={guardrail.feature} className="rounded-xl border border-border bg-card p-5" data-testid="guardrail">
            <h3 className="font-semibold">{guardrail.feature}</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div>
                <dt className="text-sm font-semibold">The AI</dt>
                <dd>{guardrail.does}</dd>
              </div>
              <div>
                <dt className="text-sm font-semibold">Never</dt>
                <dd>{guardrail.never}</dd>
              </div>
              <div>
                <dt className="text-sm font-semibold">Checked by code</dt>
                <dd>{guardrail.check}</dd>
              </div>
              <div>
                <dt className="text-sm font-semibold">If the check fails</dt>
                <dd className="text-muted-foreground">{guardrail.onFail}</dd>
              </div>
            </dl>
            <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
              {guardrail.sources.map((source) => (
                <a key={source} href={sourceUrl(source)} target="_blank" rel="noreferrer" className="font-mono text-xs text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary">
                  {source.replace(/^src\//, "")}
                </a>
              ))}
            </p>
          </article>
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">No AI at all:</span>
        {NO_AI.map((item) => (
          <span key={item} className="rounded-md bg-muted px-2 py-0.5 text-xs">
            {item}
          </span>
        ))}
      </p>
    </div>
  );
}

const PROVIDER_LABELS: Record<string, string> = { gemini: "Gemini", openrouter: "OpenRouter fallback", rules: "keyword rules (no AI)", unknown: "unknown" };

export function Evals({ cards }: { cards: EvalCard[] }) {
  if (cards.length === 0) return <p className="text-sm text-muted-foreground">No eval results are committed yet.</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2" data-testid="evals">
      {cards.map((card) => {
        const providers = Object.entries(card.providers).sort((a, b) => b[1] - a[1]);
        const total = providers.reduce((sum, [, value]) => sum + value, 0);
        const fallback = providers.some(([name]) => name !== "gemini");
        return (
          <article key={card.kind} className="rounded-xl border border-border bg-card p-5" data-testid="eval-card">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">{card.title}</h3>
              <a href={`${REPO_URL}/blob/main/eval/results/${card.file}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline">
                {new Date(card.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                <ExternalLink aria-hidden="true" className="size-3" />
              </a>
            </div>
            <dl className="mt-3 space-y-1.5 text-sm">
              {card.metrics.map((metric) => (
                <div key={metric.label} className="flex justify-between gap-3">
                  <dt className={metric.key ? "font-medium" : "text-muted-foreground"}>{metric.label}</dt>
                  <dd className={metric.key ? "flex items-center gap-1 font-mono font-semibold text-primary" : "font-mono tabular-nums"}>
                    {metric.key && metric.value === "0" && <CircleCheck aria-hidden="true" className="size-3.5" />}
                    {metric.value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-subtle-foreground">
              Answered by {providers.map(([name, value]) => `${PROVIDER_LABELS[name] ?? name} ${value}/${total}`).join(", ")}.
              {fallback ? " A worst case: the free Gemini quota ran out during this run." : ""}
            </p>
          </article>
        );
      })}
    </div>
  );
}

export function DataLedger({ rows }: { rows: RetentionRow[] }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="data-ledger">
        {rows.map((row) => (
          <li key={row.what} className="grid gap-1 p-4 sm:grid-cols-[12rem_1fr]">
            <span className="font-medium">{row.what}</span>
            <span className="text-sm">
              <span className="font-mono text-xs text-primary">{row.kept}</span>
              <span className="block text-muted-foreground">{row.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="rounded-xl border border-border p-5">
        <p className="flex items-center gap-2 font-medium">
          <ShieldOff aria-hidden="true" className="size-4 text-primary" />
          Never stored
        </p>
        <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
          {NEVER_STORED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="mt-5 border-t border-border pt-4 text-sm text-muted-foreground">
          Is a report about you?{" "}
          <Link href="/remove-report" className="text-accent underline underline-offset-2">
            Remove it
          </Link>
          . Have an account?{" "}
          <Link href="/account" className="text-accent underline underline-offset-2">
            Delete it
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

import type { ImprovementAction } from "@/lib/improvement-plan";

/** Deterministic "next steps" from the score signals with headroom. Server- and client-safe. */
export function NextSteps({ actions, owner, headingLevel: Sub }: { actions: ImprovementAction[]; owner: string; headingLevel: "h3" | "h4" }) {
  if (actions.length === 0) {
    return <p className="text-sm text-muted-foreground">Every scored signal is at or near its maximum. Nothing obvious to add.</p>;
  }

  return (
    <>
      <p className="-mt-2 mb-5 max-w-3xl text-xs text-muted-foreground">
        The score signals with the most headroom, and the repositories they apply to. Each one is real engineering work, detected from code and
        metadata, never from keywords. Gains are upper bounds because signals saturate.
      </p>
      <ol className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        {actions.map((action) => (
          <li key={action.signalId} className="flex gap-4">
            <span className="w-12 shrink-0 font-mono text-lg tabular-nums text-primary" aria-label={`Up to ${action.gain} points`}>
              +{action.gain}
            </span>
            <div className="min-w-0">
              <Sub className="text-sm font-semibold">
                {action.title}
                <span className="ml-2 font-mono text-[10px] font-normal uppercase tracking-wider text-subtle-foreground">{action.category}</span>
              </Sub>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{action.detail}</p>
              {action.repos.length > 0 && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-subtle-foreground">Start with</span>
                  {action.repos.map((repo) => (
                    <a
                      key={repo}
                      href={`https://github.com/${owner}/${repo}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-xs text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary"
                    >
                      {repo}
                    </a>
                  ))}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

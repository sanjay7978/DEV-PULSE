import { Reveal } from "@/components/ui/reveal";

export interface TimelineStep {
  hash: string;
  title: string;
  body: string;
  detail: string;
}

/** "How it works" as a git log: a branch line, one commit per stage. */
export function CommitTimeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="relative space-y-4">
      <span aria-hidden="true" className="absolute bottom-6 left-[15px] top-6 w-0.5 bg-gradient-to-b from-primary via-accent to-[var(--done)]" />
      {steps.map((step, index) => (
        <Reveal as="li" key={step.hash} delay={index * 120} className="relative flex gap-5">
          <span aria-hidden="true" className="relative z-10 mt-5 grid size-8 shrink-0 place-items-center rounded-full border-2 border-primary bg-background shadow-[0_0_0_4px_var(--background),0_0_18px_-2px_var(--primary)]">
            <span className="size-2.5 rounded-full bg-primary" />
          </span>
          <div className="spotlight flex-1 rounded-xl border border-border bg-card/70 p-5 backdrop-blur">
            <p className="flex flex-wrap items-center gap-2 font-mono text-xs text-subtle-foreground">
              <span className="rounded-md border border-border bg-muted px-1.5 py-0.5 text-accent">{step.hash}</span>
              <span>step {index + 1} of {steps.length}</span>
            </p>
            <h3 className="mt-2 text-lg font-semibold">{step.title}</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.body}</p>
            <p className="mt-3 font-mono text-xs text-primary">{step.detail}</p>
          </div>
        </Reveal>
      ))}
    </ol>
  );
}

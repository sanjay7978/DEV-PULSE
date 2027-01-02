import { CodeView } from "@/components/report/proof/code-view";
import { snippetUrl } from "@/lib/proof";
import type { CodeSide, thenNow } from "@/lib/then-now";
import { formatDay } from "@/lib/wrapped";

function Side({ label, side, repoUrl }: { label: string; side: CodeSide; repoUrl: string }) {
  const snippet = { ...side.snippet, kind: "file" as const, reason: "" };
  return (
    <div className="min-w-0">
      <h3 className="text-lg font-semibold tracking-tight">{label}</h3>
      <p className="mb-3 mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {side.repo}, as it stood on <time dateTime={side.date}>{formatDay(side.date, true)}</time>
      </p>
      <CodeView snippet={{ ...snippet, url: snippetUrl(repoUrl, side.commit, snippet) }} scrollLabel={`Code from ${side.repo}, ${side.snippet.path}`} />
    </div>
  );
}

/** Real lines from the first project beside real lines from the latest. */
export function ThenNow({ pair, repoUrl }: { pair: NonNullable<ReturnType<typeof thenNow>>; repoUrl: (repo: string) => string | null }) {
  const [then, now] = [repoUrl(pair.then.repo), repoUrl(pair.now.repo)];
  if (!then || !now) return null;
  return (
    <section aria-labelledby="then-now" data-testid="then-now">
      <h2 id="then-now" className="text-2xl font-semibold tracking-tight">
        Then vs now
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">From the first project and the latest one, in this developer&apos;s own code.</p>
      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <Side label="Then" side={pair.then} repoUrl={then} />
        <Side label="Now" side={pair.now} repoUrl={now} />
      </div>
    </section>
  );
}

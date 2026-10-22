import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AddCandidateForm } from "@/components/hiring/add-candidate-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listCandidates } from "@/lib/hiring";
import { STAGE_LABELS, type Stage } from "@/lib/pipeline";
import { requireWorkspacePage } from "@/lib/workspace";

export const metadata: Metadata = { title: "Candidates" };

export default async function CandidatesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string | string[] }> }) {
  const { org } = await requireWorkspacePage((await params).slug);
  const { q } = await searchParams;
  const query = typeof q === "string" ? q : "";
  const candidates = await listCandidates(org.id, query);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Candidates</h2>
        <form role="search" className="flex w-full gap-2 sm:w-auto" action={`/w/${org.slug}/candidates`}>
          <label htmlFor="candidate-search" className="sr-only">
            Search candidates
          </label>
          <Input id="candidate-search" name="q" defaultValue={query} placeholder="Name, email, GitHub, college" className="h-9 sm:w-72" />
          <Button type="submit" variant="outline" size="sm">
            <Search aria-hidden="true" className="size-4" />
            <span className="sr-only sm:not-sr-only">Search</span>
          </Button>
        </form>
      </div>

      <AddCandidateForm slug={org.slug} />

      {candidates.length === 0 ? (
        <p className="text-sm text-muted-foreground">{query ? `No candidates match “${query}”.` : "No candidates yet. Add one above, or add them from a job's board."}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Name</th>
                <th scope="col" className="px-4 py-2.5 font-medium">GitHub</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Jobs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {candidates.map((candidate) => (
                <tr key={candidate.id} data-testid="candidate-row">
                  <td className="px-4 py-3">
                    <Link href={`/w/${org.slug}/candidates/${candidate.id}`} className="font-medium hover:underline">
                      {candidate.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">{[candidate.college, candidate.graduationYear, candidate.email].filter(Boolean).join(" · ") || " "}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{candidate.githubUsername ? `@${candidate.githubUsername}` : <span className="text-subtle-foreground">–</span>}</td>
                  <td className="px-4 py-3">
                    <ul className="flex flex-wrap gap-1.5">
                      {candidate.applications.map((application) => (
                        <li key={application.job.id}>
                          <Badge variant={application.stage === "hired" ? "accent" : "default"}>
                            {application.job.title}: {STAGE_LABELS[application.stage as Stage]}
                          </Badge>
                        </li>
                      ))}
                      {candidate.applications.length === 0 && <li className="text-xs text-subtle-foreground">None</li>}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

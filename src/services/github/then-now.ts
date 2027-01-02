import { z } from "zod";
import type { MilestoneEvent } from "@/lib/milestones";
import { type LineOrigin, pickCode } from "@/lib/then-now";
import { githubGraphQL } from "./client";
import { fetchVivaFiles } from "./viva-files";

/** Reads one project's best source files with who wrote each line, for "Then vs now". */

const TIMEOUT_MS = 10_000;

const blameSchema = z.object({
  ranges: z.array(
    z.object({
      startingLine: z.number().int().positive(),
      endingLine: z.number().int().positive(),
      // Never add `authoredDate` here: GitHub then drops the author's timezone.
      commit: z.object({ author: z.object({ date: z.string().nullable(), user: z.object({ login: z.string() }).nullable() }).nullable() }),
    }),
  ),
});

/** A snippet of the owner's own lines; null when the project has none worth showing. Throws when GitHub doesn't answer. */
export async function fetchCode(owner: string, repo: string, technologies: string[], signal?: AbortSignal): Promise<MilestoneEvent | null> {
  const source = await fetchVivaFiles(owner, repo, technologies, signal);
  if (!source || source.files.length === 0) return null;
  const { data } = await githubGraphQL<{ repository: { object: Record<string, unknown> | null } | null }>(
    `query CodeOrigins($owner: String!, $name: String!, $revision: String!) { repository(owner: $owner, name: $name) { object(expression: $revision) { ... on Commit { ${source.files
      .map(({ path }, index) => `f${index}: blame(path: ${JSON.stringify(path)}) { ranges { startingLine endingLine commit { author { date user { login } } } } }`)
      .join("\n")} } } } }`,
    { owner, name: repo, revision: source.commit },
    TIMEOUT_MS,
    { signal },
  );
  const files = source.files.flatMap(({ path, text }, index) => {
    const blame = blameSchema.safeParse(data.repository?.object?.[`f${index}`]);
    if (!blame.success) return [];
    const origins = new Map<number, LineOrigin>();
    for (const { startingLine, endingLine, commit } of blame.data.ranges) {
      const date = commit.author?.date?.slice(0, 10) ?? null;
      for (let line = startingLine; line <= endingLine; line += 1) origins.set(line, { login: commit.author?.user?.login ?? null, date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null });
    }
    return [{ path, text, origins }];
  });
  return pickCode(owner, source.commit, files);
}

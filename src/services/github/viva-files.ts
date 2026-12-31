import { z } from "zod";
import { AppError } from "@/lib/errors";
import { MAX_FILE_CHARS } from "@/lib/proof";
import { rankSourceFiles } from "@/lib/viva";
import { githubGraphQL } from "./client";
import { fetchXrayFiles } from "./xray-files";

/**
 * Reads the source files an AI Viva asks about, from one repo, pinned to one
 * commit: the tree (the X-ray read), the ranking in `rankSourceFiles`, then
 * one GraphQL request for the top few blobs. Public code only, never stored
 * beyond the snippets the questions carry.
 */

export const FILES_PER_REPO = 3;

interface BlobNode {
  text?: string | null;
  isBinary?: boolean | null;
  byteSize?: number | null;
}

export interface VivaFiles {
  commit: string;
  /** Ranked best first; binary and oversized files are left out. */
  files: Array<{ path: string; text: string }>;
}

/** The repo's best source files, or null when the repo or its default branch is gone. */
export async function fetchVivaFiles(owner: string, repo: string, technologies: string[], signal?: AbortSignal): Promise<VivaFiles | null> {
  const tree = await fetchXrayFiles(owner, repo, signal);
  if (!tree) return null;
  const ranked = rankSourceFiles(
    tree.paths.filter((item) => item.type === "blob").map((item) => item.path),
    technologies,
  ).slice(0, FILES_PER_REPO);
  if (ranked.length === 0) return { commit: tree.commit, files: [] };

  const fields = ranked.map((path, index) => `f${index}: object(expression: ${JSON.stringify(`${tree.commit}:${path}`)}) { ... on Blob { text isBinary byteSize } }`);
  const { data, errors } = await githubGraphQL<{ repository: Record<string, BlobNode | null> | null }>(
    `query VivaFiles($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join("\n")} } }`,
    { owner, name: repo },
    15_000,
    { signal },
  );
  if (errors.some((error) => error.type !== "NOT_FOUND")) {
    throw new AppError("GitHub could not supply the requested source files", 502, "GITHUB_API_ERROR");
  }
  const found = data.repository ?? {};
  const files = ranked.flatMap((path, index) => {
    const node = found[`f${index}`];
    if (!node || node.isBinary || typeof node.text !== "string" || (node.byteSize ?? node.text.length) > MAX_FILE_CHARS) return [];
    return [{ path, text: node.text }];
  });
  return { commit: tree.commit, files };
}

const blameRangeSchema = z.object({
  startingLine: z.number().int().positive(),
  endingLine: z.number().int().positive(),
  commit: z.object({ author: z.object({ user: z.object({ login: z.string() }).nullable() }).nullable() }),
});

type LineAuthors = ReadonlyMap<number, string>;

/** GitHub's last recorded commit author for each line at the exact revision shown in the Viva. */
export async function fetchVivaLineAuthors(
  owner: string,
  repo: string,
  { commit, files }: VivaFiles,
  signal: AbortSignal,
): Promise<Map<string, LineAuthors>> {
  const fields = files.map(({ path }, index) =>
    `f${index}: blame(path: ${JSON.stringify(path)}) { ranges { startingLine endingLine commit { author { user { login } } } } }`,
  );
  const { data } = await githubGraphQL<{ repository: { object: unknown } | null }>(
    `query VivaLineAuthors($owner: String!, $name: String!, $revision: String!) {
      repository(owner: $owner, name: $name) {
        object(expression: $revision) { ... on Commit { ${fields.join("\n")} } }
      }
    }`,
    { owner, name: repo, revision: commit },
    5_000,
    { signal },
  );
  const parsed = z.record(z.string(), z.unknown()).safeParse(data.repository?.object);
  const lineAuthors = new Map<string, LineAuthors>();
  if (!parsed.success) return lineAuthors;

  files.forEach(({ path, text }, index) => {
    const result = z.object({ ranges: z.array(blameRangeSchema) }).safeParse(parsed.data[`f${index}`]);
    if (!result.success) return;
    const lineCount = text.split(/\r?\n/).length;
    const authors = new Map<number, string>();
    let previousEnd = 0;
    for (const range of result.data.ranges) {
      if (range.startingLine <= previousEnd || range.endingLine < range.startingLine || range.endingLine > lineCount) return;
      previousEnd = range.endingLine;
      const login = range.commit.author?.user?.login;
      if (!login) continue;
      for (let line = range.startingLine; line <= range.endingLine; line += 1) authors.set(line, login);
    }
    lineAuthors.set(path, authors);
  });
  return lineAuthors;
}

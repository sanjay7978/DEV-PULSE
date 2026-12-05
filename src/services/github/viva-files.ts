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
export async function fetchVivaFiles(owner: string, repo: string, technologies: string[]): Promise<VivaFiles | null> {
  const tree = await fetchXrayFiles(owner, repo);
  if (!tree) return null;
  const ranked = rankSourceFiles(
    tree.paths.filter((item) => item.type === "blob").map((item) => item.path),
    technologies,
  ).slice(0, FILES_PER_REPO);
  if (ranked.length === 0) return { commit: tree.commit, files: [] };

  const fields = ranked.map((path, index) => `f${index}: object(expression: ${JSON.stringify(`${tree.commit}:${path}`)}) { ... on Blob { text isBinary byteSize } }`);
  const { data } = await githubGraphQL<{ repository: Record<string, BlobNode | null> | null }>(
    `query VivaFiles($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join("\n")} } }`,
    { owner, name: repo },
    15_000,
  );
  const found = data.repository ?? {};
  const files = ranked.flatMap((path, index) => {
    const node = found[`f${index}`];
    if (!node || node.isBinary || typeof node.text !== "string" || (node.byteSize ?? node.text.length) > MAX_FILE_CHARS) return [];
    return [{ path, text: node.text }];
  });
  return { commit: tree.commit, files };
}

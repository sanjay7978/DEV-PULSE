import { pickSampleFiles } from "@/engine/evidence";
import type { RepoInput, TreeFile } from "@/engine";
import { githubGraphQL, isRateLimited, isTransient, orSmaller, type GitHubRequestOptions } from "./client";

/**
 * The two extra rounds behind proof-based scoring, a few repos per request:
 *   1. each repo's real top-level folders, three levels deep, with file
 *      sizes (folder by folder, never node_modules or other generated
 *      folders, which make one deep query fail);
 *   2. the test and source files `pickSampleFiles` chooses from those trees.
 * Only public files of the profile owner's own repos are read.
 */

/** Repos read this deeply: the most relevant inspected ones. */
export const MAX_PROOF_REPOS = 12;
/** Top-level folders listed per repo. */
const MAX_FOLDERS = 8;
/** Files kept per repo tree. */
const MAX_TREE_FILES = 1_500;
const MAX_SAMPLE_CHARS = 20_000;
const SKIPPED = new Set(["node_modules", ".git", "dist", "build", ".next", "out", "vendor", "venv", ".venv", "env", "__pycache__", "coverage", "target", "bin", "obj", ".turbo", ".cache", "public", "static", "assets", "docs", "images", "img"]);

interface Entry {
  name: string;
  type: string;
  object?: { entries?: Entry[] | null; byteSize?: number | null; oid?: string | null } | null;
}

function nested(depth: number): string {
  const blob = "... on Blob { byteSize oid }";
  return depth === 0
    ? `entries { name type object { ${blob} } }`
    : `entries { name type object { ${blob} ... on Tree { ${nested(depth - 1)} } } }`;
}

function treeFile(path: string, object: Entry["object"]): TreeFile {
  return {
    path,
    size: typeof object?.byteSize === "number" ? object.byteSize : null,
    ...(object?.oid ? { oid: object.oid } : {}),
  };
}

function flatten(entries: Entry[] | null | undefined, prefix: string, out: TreeFile[]): void {
  for (const entry of [...(entries ?? [])].sort((a, b) => a.name.localeCompare(b.name))) {
    if (out.length >= MAX_TREE_FILES) return;
    const path = `${prefix}/${entry.name}`;
    if (entry.type === "tree") {
      if (!SKIPPED.has(entry.name.toLowerCase())) flatten(entry.object?.entries, path, out);
    } else if (entry.type === "blob") {
      out.push(treeFile(path, entry.object));
    }
  }
}

export function proofRepos(repos: RepoInput[]): RepoInput[] {
  return repos.filter((repo) => !repo.isFork && !repo.isEmpty && repo.rootEntries !== null).slice(0, MAX_PROOF_REPOS);
}

function folders(repo: RepoInput): string[] {
  return (repo.rootEntries ?? [])
    .filter((entry) => entry.type === "tree" && !SKIPPED.has(entry.name.toLowerCase()) && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort()
    .slice(0, MAX_FOLDERS);
}

/** One request: each repo's tree (root files plus its folders three levels deep). */
export async function fetchTrees(owner: string, repos: RepoInput[], options?: GitHubRequestOptions): Promise<Map<string, TreeFile[]>> {
  const fields = repos.map((repo, index) => {
    const revision = repo.head?.oid ?? "HEAD";
    const parts = folders(repo).map((folder, folderIndex) => `d${folderIndex}: object(expression: ${JSON.stringify(`${revision}:${folder}`)}) { ... on Tree { ${nested(2)} } }`);
    return `r${index}: repository(owner: $owner, name: ${JSON.stringify(repo.name)}) { root: object(expression: ${JSON.stringify(`${revision}:`)}) { ... on Tree { entries { name type object { ... on Blob { byteSize oid } } } } } ${parts.join(" ")} }`;
  });
  const { data } = await githubGraphQL<Record<string, Record<string, { entries?: Entry[] | null } | null> | null>>(
    `query Trees($owner: String!) {\nrateLimit { cost }\n${fields.join("\n")}\n}`,
    { owner },
    READ_TIMEOUT_MS,
    options,
  );
  const trees = new Map<string, TreeFile[]>();
  repos.forEach((repo, index) => {
    const node = data[`r${index}`];
    if (!node) return;
    const files: TreeFile[] = [];
    for (const entry of node.root?.entries ?? []) {
      if (entry.type === "blob") files.push(treeFile(entry.name, entry.object));
    }
    folders(repo).forEach((folder, folderIndex) => flatten(node[`d${folderIndex}`]?.entries, folder, files));
    trees.set(repo.name, files.slice(0, MAX_TREE_FILES));
  });
  return trees;
}

/** Repos per tree or sample request: small enough that GitHub answers in a few seconds even for large repos. */
const READ_BATCH = 3;
const READ_TIMEOUT_MS = 12_000;

function chunk<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

/**
 * Runs `read` over small parallel batches. A batch that is slow or fails is
 * read one item per request instead, so a single huge repo can't take the
 * others down; what still fails is left out of the result. `onRead` gets each
 * piece as it arrives (an item can come twice).
 */
async function readInBatches<Item, Value>(items: Item[], read: (batch: Item[], options: GitHubRequestOptions) => Promise<Map<string, Value>>, options: GitHubRequestOptions, onRead: (piece: Map<string, Value>) => void = () => {}): Promise<Map<string, Value>> {
  const readPiece = async (batch: Item[], batchOptions: GitHubRequestOptions) => {
    const piece = await read(batch, batchOptions);
    onRead(piece);
    return piece;
  };
  const alone = async (item: Item, itemOptions: GitHubRequestOptions): Promise<Map<string, Value>> => {
    try {
      return await readPiece([item], { ...itemOptions, retry: false });
    } catch (error) {
      // Told to back off: keep what was read; the client sends nothing more for this analysis.
      if (isTransient(error) || isRateLimited(error)) return new Map();
      throw error;
    }
  };
  const results = await Promise.all(
    chunk(items, READ_BATCH).map((batch) =>
      orSmaller(
        (batchOptions) => readPiece(batch, batchOptions),
        async (itemOptions) => new Map((await Promise.all(batch.map((item) => alone(item, itemOptions)))).flatMap((result) => [...result])),
        options,
      ),
    ),
  );
  return new Map(results.flatMap((result) => [...result]));
}

/** Every repo's tree. Repos GitHub couldn't list are missing from the map. */
export function fetchAllTrees(owner: string, repos: RepoInput[], options: GitHubRequestOptions = {}, onRead?: (trees: Map<string, TreeFile[]>) => void): Promise<Map<string, TreeFile[]>> {
  return readInBatches(repos, (batch, batchOptions) => fetchTrees(owner, batch, batchOptions), options, onRead);
}

/** Every repo's sampled files. Repos GitHub couldn't read are missing from the map. */
export function fetchAllSamples(owner: string, picks: Map<string, string[]>, options: GitHubRequestOptions = {}, revisions?: Map<string, string>): Promise<Map<string, Record<string, string>>> {
  return readInBatches([...picks].filter(([, paths]) => paths.length > 0), (batch, batchOptions) => fetchSamples(owner, new Map(batch), batchOptions, revisions), options);
}

/** One request: the sampled test and source files of every repo. */
export async function fetchSamples(owner: string, picks: Map<string, string[]>, options?: GitHubRequestOptions, revisions?: Map<string, string>): Promise<Map<string, Record<string, string>>> {
  const entries = [...picks].filter(([, paths]) => paths.length > 0);
  if (entries.length === 0) return new Map();
  const fields = entries.map(([name, paths], index) => {
    const files = paths.map((path, fileIndex) => `f${fileIndex}: object(expression: ${JSON.stringify(`${revisions?.get(name) ?? "HEAD"}:${path}`)}) { ... on Blob { text isBinary } }`);
    return `r${index}: repository(owner: $owner, name: ${JSON.stringify(name)}) { ${files.join(" ")} }`;
  });
  const { data } = await githubGraphQL<Record<string, Record<string, { text?: string | null; isBinary?: boolean | null } | null> | null>>(
    `query Samples($owner: String!) {\nrateLimit { cost }\n${fields.join("\n")}\n}`,
    { owner },
    READ_TIMEOUT_MS,
    options,
  );
  const samples = new Map<string, Record<string, string>>();
  entries.forEach(([name, paths], index) => {
    const node = data[`r${index}`];
    const files: Record<string, string> = {};
    paths.forEach((path, fileIndex) => {
      const blob = node?.[`f${fileIndex}`];
      if (blob && !blob.isBinary && typeof blob.text === "string") files[path] = blob.text.slice(0, MAX_SAMPLE_CHARS);
    });
    samples.set(name, files);
  });
  return samples;
}

/** Which files to read per repo, from its tree. */
export function samplePicks(trees: Map<string, TreeFile[]>): Map<string, string[]> {
  return new Map([...trees].map(([name, tree]) => {
    const { tests, sources } = pickSampleFiles(tree);
    return [name, [...tests, ...sources]];
  }));
}

import type { XrayInput, XrayPath } from "@/lib/xray";
import { MAX_XRAY_PATHS } from "@/lib/xray";
import { githubGraphQL } from "./client";

/**
 * Reads what an X-ray needs from one repo in a single GraphQL request,
 * pinned to the default branch's commit: the file tree four levels deep and
 * the root manifests. Only names and the three manifests are read; no
 * source code.
 */

interface BlobNode {
  text?: string | null;
  isBinary?: boolean | null;
  byteSize?: number | null;
}
interface Entry {
  name: string;
  type: string;
  object?: { entries?: Entry[] | null } | null;
}
interface Response {
  repository: {
    defaultBranchRef: { target: { oid?: string | null } | null } | null;
    root: { entries?: Entry[] | null } | null;
    packageJson: BlobNode | null;
    requirementsTxt: BlobNode | null;
    pyprojectToml: BlobNode | null;
  } | null;
}

const BLOB = "... on Blob { text isBinary byteSize }";
const MAX_MANIFEST_BYTES = 100_000;
/** Never walked into: they're generated or vendored, and can be huge. */
const SKIPPED = new Set(["node_modules", ".git", "dist", "build", ".next", "vendor", "venv", ".venv", "__pycache__", "coverage", "target"]);

/** Entries `depth` levels deep below a folder. */
function tree(depth: number): string {
  return depth === 0 ? "entries { name type }" : `entries { name type object { ... on Tree { ${tree(depth - 1)} } } }`;
}
/** Folders read per repo: generated folders are skipped, so this covers real code. */
const MAX_FOLDERS = 30;

function text(node: BlobNode | null | undefined): string | undefined {
  if (!node || node.isBinary || typeof node.text !== "string") return undefined;
  if ((node.byteSize ?? node.text.length) > MAX_MANIFEST_BYTES) return undefined;
  return node.text;
}

export function flattenTree(entries: Entry[] | null | undefined, prefix = "", out: XrayPath[] = []): XrayPath[] {
  for (const entry of [...(entries ?? [])].sort((a, b) => a.name.localeCompare(b.name))) {
    if (out.length >= MAX_XRAY_PATHS) break;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    const tree = entry.type === "tree";
    out.push({ path, type: tree ? "tree" : "blob" });
    if (tree && !SKIPPED.has(entry.name.toLowerCase())) flattenTree(entry.object?.entries, path, out);
  }
  return out;
}

/**
 * The repo's tree and manifests, or null when the repo or its default branch
 * is gone. Two requests: the root and manifests, then each real folder three
 * levels deep at the same commit (one big nested query fails on repos that
 * commit node_modules). If GitHub balks at the folders, they're read
 * one level deep instead.
 */
export async function fetchXrayFiles(owner: string, repo: string, signal?: AbortSignal): Promise<XrayInput | null> {
  const { data } = await githubGraphQL<Response>(
    `query Xray($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) {
        defaultBranchRef { target { oid } }
        root: object(expression: "HEAD:") { ... on Tree { ${tree(0)} } }
        packageJson: object(expression: "HEAD:package.json") { ${BLOB} }
        requirementsTxt: object(expression: "HEAD:requirements.txt") { ${BLOB} }
        pyprojectToml: object(expression: "HEAD:pyproject.toml") { ${BLOB} }
      }
    }`,
    { owner, name: repo },
    15_000,
    { signal },
  );
  const repository = data.repository;
  const commit = repository?.defaultBranchRef?.target?.oid;
  if (!repository || !commit) return null;
  const texts: Record<string, string> = {};
  const put = (path: string, node: BlobNode | null | undefined) => {
    const value = text(node);
    if (value !== undefined) texts[path] = value;
  };
  put("package.json", repository.packageJson);
  put("requirements.txt", repository.requirementsTxt);
  put("pyproject.toml", repository.pyprojectToml);

  const root = repository.root?.entries ?? [];
  const folders = root
    .filter((entry) => entry.type === "tree" && !SKIPPED.has(entry.name.toLowerCase()) && (!entry.name.startsWith(".") || entry.name === ".github"))
    .map((entry) => entry.name)
    .sort()
    .slice(0, MAX_FOLDERS);

  const readFolders = async (depth: number) => {
    const fields = folders.map((name, index) => `f${index}: object(expression: ${JSON.stringify(`${commit}:${name}`)}) { ... on Tree { ${tree(depth)} } }`);
    const { data: nested } = await githubGraphQL<{ repository: Record<string, { entries?: Entry[] | null } | null> | null }>(
      `query XrayFolders($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join("\n")} } }`,
      { owner, name: repo },
      20_000,
      { signal },
    );
    return nested.repository ?? {};
  };
  let nested: Record<string, { entries?: Entry[] | null } | null> = {};
  if (folders.length > 0) {
    try {
      nested = await readFolders(2);
    } catch (error) {
      if (signal?.aborted) throw error;
      nested = await readFolders(0);
    }
  }
  const children = new Map(folders.map((name, index) => [name, nested[`f${index}`]?.entries ?? null]));
  const entries: Entry[] = root.map((entry) => (children.has(entry.name) ? { ...entry, object: { entries: children.get(entry.name) } } : entry));
  return { commit, paths: flattenTree(entries), texts };
}

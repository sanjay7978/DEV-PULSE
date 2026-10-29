import { MAX_FILE_CHARS, type ProofClaim, type ProofEntry, type ProofFiles, proofTargets, TEST_FILE } from "@/lib/proof";
import { githubGraphQL } from "./client";

/**
 * Reads the files a proof needs from one repo, pinned to one commit: two
 * small GraphQL requests. The first gets the commit, the root listing, the
 * manifests and the workflows (what the engine reads); the second gets any
 * config files and test folders the claim points at.
 */

interface BlobNode {
  text?: string | null;
  isBinary?: boolean | null;
  byteSize?: number | null;
}

interface TreeNode {
  entries?: Array<{ name: string; type: string; object?: BlobNode | null }> | null;
}

interface BaseResponse {
  repository: {
    defaultBranchRef: { target: { oid?: string | null } | null } | null;
    root: TreeNode | null;
    packageJson: BlobNode | null;
    requirementsTxt: BlobNode | null;
    pyprojectToml: BlobNode | null;
    workflows: TreeNode | null;
  } | null;
}

const BLOB = "... on Blob { text isBinary byteSize }";
const MAX_WORKFLOWS = 10;
const MAX_TEST_FILES = 6;

const at = (commit: string, path: string) => JSON.stringify(`${commit}:${path}`);

function text(node: BlobNode | null | undefined): string | undefined {
  if (!node || node.isBinary || typeof node.text !== "string") return undefined;
  if ((node.byteSize ?? node.text.length) > MAX_FILE_CHARS) return undefined;
  return node.text;
}

function entries(tree: TreeNode | null | undefined): ProofEntry[] {
  return (tree?.entries ?? []).map((entry) => ({ name: entry.name, type: entry.type === "tree" ? "tree" : "blob" }));
}

/** The repo's files for a claim, or null when the repo or its default branch is gone. */
export async function fetchProofFiles(owner: string, repo: string, claim: ProofClaim): Promise<ProofFiles | null> {
  const { data } = await githubGraphQL<BaseResponse>(
    `query ProofBase($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) {
        defaultBranchRef { target { oid } }
        root: object(expression: "HEAD:") { ... on Tree { entries { name type } } }
        packageJson: object(expression: "HEAD:package.json") { ${BLOB} }
        requirementsTxt: object(expression: "HEAD:requirements.txt") { ${BLOB} }
        pyprojectToml: object(expression: "HEAD:pyproject.toml") { ${BLOB} }
        workflows: object(expression: "HEAD:.github/workflows") { ... on Tree { entries { name type object { ${BLOB} } } } }
      }
    }`,
    { owner, name: repo },
    15_000,
  );
  const repository = data.repository;
  const commit = repository?.defaultBranchRef?.target?.oid;
  if (!repository || !commit) return null;

  const files: ProofFiles = { commit, root: entries(repository.root), texts: {}, trees: {} };
  const put = (path: string, node: BlobNode | null | undefined) => {
    const value = text(node);
    if (value !== undefined) files.texts[path] = value;
  };
  put("package.json", repository.packageJson);
  put("requirements.txt", repository.requirementsTxt);
  put("pyproject.toml", repository.pyprojectToml);
  for (const entry of (repository.workflows?.entries ?? []).filter((item) => /\.ya?ml$/i.test(item.name)).slice(0, MAX_WORKFLOWS)) {
    put(`.github/workflows/${entry.name}`, entry.object);
  }

  // Second request: config files and test folders, at the same commit.
  const targets = proofTargets(claim, files.root);
  if (targets.blobs.length + targets.trees.length > 0) {
    const fields = [
      ...targets.blobs.map((path, index) => `b${index}: object(expression: ${at(commit, path)}) { ${BLOB} }`),
      ...targets.trees.map((path, index) => `t${index}: object(expression: ${at(commit, path)}) { ... on Tree { entries { name type object { ${BLOB} } } } }`),
    ];
    const { data: extra } = await githubGraphQL<{ repository: Record<string, (BlobNode & TreeNode) | null> | null }>(
      `query ProofFiles($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join("\n")} } }`,
      { owner, name: repo },
      15_000,
    );
    const found = extra.repository ?? {};
    targets.blobs.forEach((path, index) => put(path, found[`b${index}`]));
    targets.trees.forEach((path, index) => {
      const tree = found[`t${index}`];
      files.trees[path] = entries(tree);
      // Keep the text of a few files from each test folder, so one can be shown.
      const blobs = (tree?.entries ?? []).filter((item) => item.type === "blob").sort((a, b) => Number(TEST_FILE.test(b.name)) - Number(TEST_FILE.test(a.name)));
      for (const entry of blobs.slice(0, MAX_TEST_FILES)) put(`${path}/${entry.name}`, entry.object);
    });
  }
  return files;
}

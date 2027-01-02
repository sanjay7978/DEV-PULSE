import { isSourcePath } from "./evidence";
import type { RepoAssessment, RepoInput } from "./types";

const MIN_SHARED_FILES = 4;
const MIN_SHARED_BYTES = 2_000;
const MIN_MATCH_SHARE = 0.8;
const MIN_FILE_BYTES = 80;

interface Project {
  repo: RepoInput;
  assessment: RepoAssessment;
}

export interface SourceFingerprint {
  files: Map<string, { oid: string; size: number }>;
  bytes: number;
}

export function sourceFingerprint(repo: RepoInput): SourceFingerprint | null {
  const files: SourceFingerprint["files"] = new Map();
  for (const { path, size, oid } of repo.tree ?? []) {
    if (oid && size !== null && size >= MIN_FILE_BYTES && isSourcePath(path)) {
      files.set(path, { oid, size });
    }
  }
  const bytes = [...files.values()].reduce((total, file) => total + file.size, 0);
  return files.size >= MIN_SHARED_FILES && bytes >= MIN_SHARED_BYTES ? { files, bytes } : null;
}

function nearlyIdentical(a: SourceFingerprint, b: SourceFingerprint): boolean {
  let matched = 0;
  let bytes = 0;
  for (const [path, file] of a.files) {
    if (b.files.get(path)?.oid === file.oid) {
      matched++;
      bytes += file.size;
    }
  }
  return matched >= MIN_SHARED_FILES && bytes >= MIN_SHARED_BYTES &&
    matched >= MIN_MATCH_SHARE * Math.max(a.files.size, b.files.size) &&
    bytes >= MIN_MATCH_SHARE * Math.max(a.bytes, b.bytes);
}

/**
 * Exact copies share a root tree ID. Near copies need several identical source
 * blobs and high overlap in both directions. Only compare against retained
 * projects so a chain of progressively different copies cannot merge them.
 */
export function applyDuplicateWeights(projects: Project[], fingerprintOf: typeof sourceFingerprint = sourceFingerprint): void {
  const ranked = projects.filter(({ assessment }) => assessment.weight > 0)
    .sort((a, b) => b.assessment.weight - a.assessment.weight || a.repo.name.localeCompare(b.repo.name));
  const byRoot = new Map<string, string>();
  const fingerprintsByRoot = new Map<string, SourceFingerprint>();
  const fingerprintsByProject = new Map<string, SourceFingerprint>();
  for (const { repo } of ranked) {
    const fingerprint = fingerprintOf(repo);
    if (!fingerprint) continue;
    fingerprintsByProject.set(repo.name, fingerprint);
    const oid = repo.rootTreeOid;
    const known = oid ? fingerprintsByRoot.get(oid) : undefined;
    if (oid && (!known || fingerprint.files.size > known.files.size)) fingerprintsByRoot.set(oid, fingerprint);
  }
  const representatives: Array<{ name: string; fingerprint: SourceFingerprint }> = [];
  for (const { repo, assessment } of ranked) {
    const oid = repo.rootTreeOid;
    const exact = oid ? byRoot.get(oid) : undefined;
    if (exact) {
      assessment.weight = 0;
      assessment.reasons.push(`Identical tracked contents to ${exact}; counted once`);
      continue;
    }

    const fingerprint = oid ? fingerprintsByRoot.get(oid) : fingerprintsByProject.get(repo.name);
    const matching = fingerprint ? representatives.find((item) => nearlyIdentical(fingerprint, item.fingerprint)) : undefined;
    if (matching) {
      assessment.weight = 0;
      assessment.reasons.push(`Near-identical inspected source to ${matching.name}; counted once`);
      if (oid) byRoot.set(oid, repo.name);
      continue;
    }
    if (oid) byRoot.set(oid, repo.name);
    if (fingerprint) representatives.push({ name: repo.name, fingerprint });
  }
}

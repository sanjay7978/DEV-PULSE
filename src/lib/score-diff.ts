import type { ScoreSnapshot } from "@/lib/schemas";

/**
 * "What changed" between two analyses of the same profile. Pure and
 * client-safe. Snapshots from different scoring versions aren't comparable,
 * so the baseline is always the most recent earlier snapshot of the same
 * version.
 */

export interface ScoreChange {
  previous: ScoreSnapshot;
  latest: ScoreSnapshot;
  scoreDelta: number;
  categories: { id: string; delta: number }[];
  technologiesGained: string[];
  technologiesLost: string[];
  originalReposDelta: number;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

export function diffSnapshots(previous: ScoreSnapshot, latest: ScoreSnapshot): ScoreChange | null {
  if (previous.scoringVersion !== latest.scoringVersion) return null;
  const before = new Set(previous.technologies);
  const after = new Set(latest.technologies);
  const ids = [...new Set([...Object.keys(previous.categories), ...Object.keys(latest.categories)])];

  return {
    previous,
    latest,
    scoreDelta: latest.score - previous.score,
    categories: ids
      .map((id) => ({ id, delta: round1((latest.categories[id] ?? 0) - (previous.categories[id] ?? 0)) }))
      .filter((change) => change.delta !== 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)),
    technologiesGained: latest.technologies.filter((name) => !before.has(name)).sort(),
    technologiesLost: previous.technologies.filter((name) => !after.has(name)).sort(),
    originalReposDelta: latest.originalRepos - previous.originalRepos,
  };
}

/** Change from the first snapshot of the latest scoring version to the latest one ("up 14 since March"). */
export function changeSinceFirst(snapshots: ScoreSnapshot[]): ScoreChange | null {
  const latest = snapshots.at(-1);
  if (!latest) return null;
  const sameVersion = snapshots.filter((snapshot) => snapshot.scoringVersion === latest.scoringVersion);
  return sameVersion.length >= 2 ? diffSnapshots(sameVersion[0], latest) : null;
}

/** Change since the analysis right before the latest one, within the same scoring version. */
export function changeSincePrevious(snapshots: ScoreSnapshot[]): ScoreChange | null {
  const latest = snapshots.at(-1);
  if (!latest) return null;
  const sameVersion = snapshots.filter((snapshot) => snapshot.scoringVersion === latest.scoringVersion);
  return sameVersion.length >= 2 ? diffSnapshots(sameVersion[sameVersion.length - 2], latest) : null;
}

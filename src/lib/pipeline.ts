/**
 * Hiring pipeline vocabulary and card ordering. Pure and client-safe: the
 * board moves cards optimistically with moveCard, and the server applies
 * the same move to the database.
 */

export const STAGES = ["applied", "screened", "online_test", "interview", "offer", "hired", "rejected"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  applied: "Applied",
  screened: "Screened",
  online_test: "Online test",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Rejected",
};

export const JOB_TYPES = ["internship", "full_time", "campus_drive"] as const;
export type JobTypeId = (typeof JOB_TYPES)[number];
export const JOB_TYPE_LABELS: Record<JobTypeId, string> = { internship: "Internship", full_time: "Full-time", campus_drive: "Campus drive" };

export const JOB_STATUSES = ["open", "draft", "closed"] as const;
export type JobStatusId = (typeof JOB_STATUSES)[number];
export const JOB_STATUS_LABELS: Record<JobStatusId, string> = { open: "Open", draft: "Draft", closed: "Closed" };

export type Columns = Record<Stage, string[]>;

export function emptyColumns(): Columns {
  return Object.fromEntries(STAGES.map((stage) => [stage, []])) as unknown as Columns;
}

/** Groups ids into stage columns, ordered by position (ties keep input order). */
export function toColumns(items: Array<{ id: string; stage: Stage; position: number }>): Columns {
  const columns = emptyColumns();
  const sorted = items.map((item, index) => ({ item, index })).sort((a, b) => a.item.position - b.item.position || a.index - b.index);
  for (const { item } of sorted) columns[item.stage].push(item.id);
  return columns;
}

export function stageOf(columns: Columns, id: string): Stage | null {
  return STAGES.find((stage) => columns[stage].includes(id)) ?? null;
}

/**
 * Moves a card to `index` within `toStage` (clamped to the column). Returns
 * new columns; the input is not modified. Unknown ids leave columns unchanged.
 */
export function moveCard(columns: Columns, id: string, toStage: Stage, index: number): Columns {
  const from = stageOf(columns, id);
  if (!from) return columns;
  const next = { ...columns } as Columns;
  next[from] = columns[from].filter((card) => card !== id);
  const target = from === toStage ? next[from] : [...columns[toStage]];
  const at = Math.max(0, Math.min(Number.isFinite(index) ? Math.trunc(index) : target.length, target.length));
  target.splice(at, 0, id);
  next[toStage] = target;
  return next;
}

export interface StageCounts {
  total: number;
  byStage: Record<Stage, number>;
}

export function countStages(stages: Stage[]): StageCounts {
  const byStage = Object.fromEntries(STAGES.map((stage) => [stage, 0])) as Record<Stage, number>;
  for (const stage of stages) byStage[stage] += 1;
  return { total: stages.length, byStage };
}

/** Pipeline columns that still need action (everything except the two outcomes). */
export const ACTIVE_STAGES: readonly Stage[] = STAGES.filter((stage) => stage !== "hired" && stage !== "rejected");

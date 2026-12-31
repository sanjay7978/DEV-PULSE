import { ROLE_PRESETS, type RoleId, scoreForRole } from "@/engine/roles";
import { partialCaption } from "@/lib/partial-score";
import { matchJob } from "@/lib/job-match";
import { type AnalysisResult, githubUsernameSchema, type JobRequirement } from "@/lib/schemas";

/**
 * Shortlist mode: parse a pasted list of candidates, rank analyzed profiles by
 * the evidence for one job, and export the result as CSV. The profile score
 * never decides an order: it isn't validated against human judgement, and it
 * doesn't know the job. Pure and client-safe.
 */

export const SHORTLIST_MAX = 10;

export interface ParsedUsernames {
  usernames: string[];
  invalid: string[];
  /** Valid names beyond SHORTLIST_MAX that were left out. */
  overLimit: string[];
}

/** Accepts commas, whitespace, newlines, "@name", and github.com URLs. Case-insensitive dedupe, original spelling kept. */
export function parseUsernames(text: string): ParsedUsernames {
  const seen = new Set<string>();
  const usernames: string[] = [];
  const invalid: string[] = [];
  const overLimit: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const token = raw
      .trim()
      .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "")
      .replace(/^@/, "")
      .replace(/[/?#].*$/, "");
    if (!token) continue;
    const parsed = githubUsernameSchema.safeParse(token);
    if (!parsed.success) {
      invalid.push(raw.trim());
      continue;
    }
    const key = parsed.data.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    (usernames.length < SHORTLIST_MAX ? usernames : overLimit).push(parsed.data);
  }
  return { usernames, invalid, overLimit };
}

export type CandidateState =
  | { username: string; status: "queued" }
  | { username: string; status: "running"; stage: string | null }
  | { username: string; status: "error"; message: string }
  | { username: string; status: "done"; report: AnalysisResult };

export interface RankedCandidate {
  username: string;
  /** Null without a job to rank against. Equal evidence shares a rank. */
  rank: number | null;
  status: CandidateState["status"];
  message?: string;
  stage?: string | null;
  report?: AnalysisResult;
  score?: number;
  roleScore?: number;
  fit?: { fitScore: number | null; demonstrated: number; assessable: number; gaps: string[] };
  technologies?: string[];
}

function summarize(candidate: CandidateState, role: RoleId, requirements: JobRequirement[] | null): RankedCandidate {
  if (candidate.status !== "done") {
    return {
      username: candidate.username,
      rank: null,
      status: candidate.status,
      message: candidate.status === "error" ? candidate.message : undefined,
      stage: candidate.status === "running" ? candidate.stage : undefined,
    };
  }
  const report = candidate.report;
  const roleScore = scoreForRole({ categories: report.scoring.categories, skillCoverage: report.skillCoverage }, role).score;
  let fit: RankedCandidate["fit"];
  if (requirements) {
    const match = matchJob(requirements, report);
    fit = {
      fitScore: match.fitScore,
      demonstrated: match.required.demonstrated,
      assessable: match.required.assessable,
      gaps: match.requirements.filter((item) => item.importance === "required" && item.status === "no-evidence").map((item) => item.name),
    };
  }
  return {
    username: report.profile.username,
    rank: null,
    status: "done",
    report,
    score: report.score,
    roleScore,
    fit,
    technologies: report.technologies
      .filter((technology) => technology.strength === "strong" && technology.category !== "language")
      .sort((a, b) => b.repos.length - a.repos.length || a.name.localeCompare(b.name))
      .slice(0, 3)
      .map((technology) => technology.name),
  };
}

/**
 * Ranks finished candidates; unfinished and failed ones follow in input order.
 * With a job description: fit, then required skills demonstrated; candidates
 * equal on both share a rank. Without one there is no ranking, only the input
 * order.
 */
export function rankShortlist(candidates: CandidateState[], { role, requirements }: { role: RoleId; requirements: JobRequirement[] | null }): RankedCandidate[] {
  const rows = candidates.map((candidate, index) => ({ row: summarize(candidate, role, requirements), index }));
  const done = rows.filter(({ row }) => row.status === "done");
  const pending = rows.filter(({ row }) => row.status === "queued" || row.status === "running");
  const failed = rows.filter(({ row }) => row.status === "error");

  const byEvidence = (x: RankedCandidate, y: RankedCandidate) =>
    (y.fit?.fitScore ?? -1) - (x.fit?.fitScore ?? -1) || (y.fit?.demonstrated ?? 0) - (x.fit?.demonstrated ?? 0);
  done.sort((a, b) => byEvidence(a.row, b.row) || a.index - b.index);

  const ranked: RankedCandidate[] = [];
  for (const [index, { row }] of done.entries()) {
    const previous = ranked[index - 1];
    // Nothing in the job could be checked against code: no evidence, no rank.
    const rank = typeof row.fit?.fitScore !== "number" ? null : previous && byEvidence(previous, row) === 0 ? previous.rank : index + 1;
    ranked.push({ ...row, rank });
  }
  return [...ranked, ...pending.map(({ row }) => row), ...failed.map(({ row }) => row)];
}

/**
 * A spreadsheet cell, quoted per RFC 4180. Values that start with = + - @ (or
 * a tab/CR) get a leading apostrophe: names and repo names are written by
 * GitHub users, and a spreadsheet would otherwise run them as formulas.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: RankedCandidate[], { role, hasJob, siteUrl }: { role: RoleId; hasJob: boolean; siteUrl: string }): string {
  const roleLabel = ROLE_PRESETS[role].label;
  const header = [
    "Rank",
    "Username",
    "Name",
    ...(hasJob ? ["Job fit", "Required skills demonstrated", "Required gaps"] : []),
    "Profile score (not used to rank)",
    ...(role === "general" ? [] : [`${roleLabel} score (not used to rank)`]),
    "Top technologies",
    "Report",
    "Status",
  ];
  const lines = rows.map((row) =>
    [
      row.rank ?? "",
      row.username,
      row.report?.profile.name ?? "",
      ...(hasJob ? [row.fit?.fitScore ?? "", row.fit ? `${row.fit.demonstrated}/${row.fit.assessable}` : "", row.fit?.gaps.join("; ") ?? ""] : []),
      row.score ?? "",
      ...(role === "general" ? [] : [row.roleScore ?? ""]),
      row.technologies?.join("; ") ?? "",
      row.status === "done" ? `${siteUrl.replace(/\/$/, "")}/report/${row.username.toLowerCase()}` : "",
      row.status === "done" ? (partialCaption(row.report?.partial) ?? "analyzed") : row.status === "error" ? `error: ${row.message ?? ""}` : row.status,
    ]
      .map((cell) => csvCell(cell))
      .join(","),
  );
  // The BOM makes Excel open UTF-8 correctly; CRLF line endings per RFC 4180.
  return `﻿${[header.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}

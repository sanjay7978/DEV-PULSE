import { TECH_RULES } from "@/engine/rules";
import { canonicalizeRequirement, matchJob, mentionsRequirement, requirementKey, WEIGHT } from "@/lib/job-match";
import type {
  AnalysisResult,
  JobRequirement,
  RequirementMatch,
  ResumeCheckResult,
  ResumeClaims,
  ResumeMention,
  ThreeWayMatchResult,
  ThreeWayRegion,
  ThreeWayRequirement,
} from "@/lib/schemas";

/**
 * The three-way match: every job requirement, checked against what the resume
 * claims and what the GitHub code shows. Pure and deterministic, and
 * client-safe. The GitHub side is job match's `matchOne` unchanged, so
 * nothing written in a resume or a job description can make code evidence
 * appear; the resume side only decides whether the resume *mentions* it.
 */

const REGION_ORDER: Record<ThreeWayRegion, number> = { proven: 0, hidden: 1, unbacked: 2, gap: 3, unassessable: 4 };

/** "a", "a and b", "a, b and c". */
export function listPhrase(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Whether one claimed term ("Express", "pytest") satisfies a requirement. */
function claimSatisfies(term: string, requirement: Pick<JobRequirement, "name" | "kind">, key: string): boolean {
  const claimed = { name: term, kind: "technology" as const };
  if (requirementKey(claimed) === key) return true;
  const target = canonicalizeRequirement(requirement);
  const canonical = canonicalizeRequirement(claimed);
  if (canonical.type !== "technology") return false;
  // A family ("SQL databases", "LLMs") is claimed by any of its members ("PostgreSQL", "Gemini").
  if (target.type === "group") return target.members.includes(canonical.name);
  // "Automated testing" is claimed by a testing framework.
  if (target.type === "practice" && target.signalId === "tests") return TECH_RULES.find((rule) => rule.name === canonical.name)?.category === "testing";
  return false;
}

/** Where the resume claims a requirement: skills, projects (with their matched repo), or failing those, anywhere in its text. */
export function resumeMentions(requirement: Pick<JobRequirement, "name" | "kind">, claims: ResumeClaims, resumeText: string, check: Pick<ResumeCheckResult, "projects">): ResumeMention[] {
  if (canonicalizeRequirement(requirement).type === "other") return [];
  const key = requirementKey(requirement);
  const mentions: ResumeMention[] = [];
  for (const skill of claims.skills) {
    if (claimSatisfies(skill, requirement, key)) mentions.push({ kind: "skill", name: skill, repo: null });
  }
  for (const project of claims.projects) {
    if (!project.technologies.some((technology) => claimSatisfies(technology, requirement, key))) continue;
    const repo = check.projects.find((item) => item.claim.name === project.name)?.match?.repo ?? null;
    mentions.push({ kind: "project", name: project.name, repo });
  }
  if (mentions.length === 0 && mentionsRequirement(requirement, resumeText)) mentions.push({ kind: "text", name: "Resume text", repo: null });
  return mentions;
}

function regionFor(match: RequirementMatch, onResume: boolean): ThreeWayRegion {
  if (match.status === "not-assessable") return "unassessable";
  const inCode = match.status === "demonstrated";
  if (inCode) return onResume ? "proven" : "hidden";
  return onResume ? "unbacked" : "gap";
}

function actionFor(match: RequirementMatch, region: ThreeWayRegion, mentions: ResumeMention[]): string {
  const repos = match.repos.length > 0 ? `: ${listPhrase(match.repos)}` : "";
  switch (region) {
    case "proven":
      return match.repos.length > 0 ? `Lead with this. The code in ${listPhrase(match.repos)} backs it up.` : `Lead with this. ${match.note}.`;
    case "hidden":
      return `Add it to your resume. ${match.note}${repos}.`;
    case "unbacked":
      return match.status === "mentioned"
        ? "Only mentioned in READMEs, not used in code. Ship a small project that uses it, or be ready to explain where you did."
        : "No public code shows it. Be ready to explain where you used it; private or work code counts.";
    case "gap":
      return match.importance === "required"
        ? "Required, and missing from both. Worth a small project before you apply."
        : "Nice to have, and missing from both. Learn it if there's time.";
    case "unassessable":
      return mentions.length > 0 ? "Your resume covers it. GitHub can't show this kind of requirement." : "GitHub can't show this. Make sure your resume speaks to it.";
  }
}

function questionFor(match: RequirementMatch, mentions: ResumeMention[]): string {
  const project = mentions.find((mention) => mention.kind === "project");
  return project
    ? `Your resume ties ${match.name} to ${project.name}. Which part of it did you build with ${match.name}, and how?`
    : `Your resume lists ${match.name}. Where have you used it, and what did you build with it?`;
}

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : null);

export interface ThreeWayInput {
  requirements: JobRequirement[];
  claims: ResumeClaims;
  /** The redacted resume text, used only to find mentions the extraction missed. */
  resumeText: string;
  check: ResumeCheckResult;
  report: AnalysisResult;
  jobSource: ThreeWayMatchResult["jobSource"];
  droppedRequirements: number;
}

export function threeWayMatch({ requirements, claims, resumeText, check, report, jobSource, droppedRequirements }: ThreeWayInput): ThreeWayMatchResult {
  const job = matchJob(requirements, report);
  const items: ThreeWayRequirement[] = job.requirements.map((match) => {
    const mentions = resumeMentions(match, claims, resumeText, check);
    const region = regionFor(match, mentions.length > 0);
    return {
      ...match,
      key: requirementKey(match),
      region,
      resume: mentions,
      action: actionFor(match, region, mentions),
      question: region === "unbacked" ? questionFor(match, mentions) : null,
    };
  });
  items.sort((a, b) => REGION_ORDER[a.region] - REGION_ORDER[b.region] || (a.importance === b.importance ? 0 : a.importance === "required" ? -1 : 1) || a.name.localeCompare(b.name));

  const assessable = items.filter((item) => item.region !== "unassessable");
  const weight = (list: ThreeWayRequirement[]) => list.reduce((sum, item) => sum + WEIGHT[item.importance], 0);
  const total = weight(assessable);
  const count = (region: ThreeWayRegion) => items.filter((item) => item.region === region).length;

  return {
    username: report.profile.username,
    analyzedAt: report.meta.analyzedAt,
    scores: {
      github: job.fitScore,
      resume: pct(weight(assessable.filter((item) => item.resume.length > 0)), total),
      backed: pct(weight(assessable.filter((item) => item.region === "proven")), total),
    },
    counts: { proven: count("proven"), hidden: count("hidden"), unbacked: count("unbacked"), gap: count("gap"), unassessable: count("unassessable") },
    requirements: items,
    jobSource,
    droppedRequirements,
    resumeSource: check.extraction.source,
    resumeLimited: check.extraction.limited,
    ignoredInstructions: check.extraction.ignoredInstructions,
  };
}

// ---------------------------------------------------------------------------
// The diagram: three circles, and one dot per requirement inside its region.

export const VENN = {
  width: 600,
  height: 500,
  radius: 140,
  circles: {
    job: { x: 300, y: 172 },
    resume: { x: 206, y: 306 },
    github: { x: 394, y: 306 },
  },
} as const;

type Point = { x: number; y: number };
export type PlottedRegion = Exclude<ThreeWayRegion, "unassessable">;

/** A point well inside each region: label anchors, and the fallback when sampling finds no room. */
export const REGION_ANCHORS: Record<PlottedRegion, Point> = {
  proven: { x: 300, y: 262 },
  hidden: { x: 384, y: 206 },
  unbacked: { x: 216, y: 206 },
  gap: { x: 300, y: 92 },
};

const MARGIN = 10;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const inside = (center: Point, point: Point, margin: number) => distance(center, point) < VENN.radius - margin;
const outside = (center: Point, point: Point, margin: number) => distance(center, point) > VENN.radius + margin;

/** Whether a point sits in a region of the diagram, at least `margin` from every edge. */
export function inRegion(point: Point, region: PlottedRegion, margin = MARGIN): boolean {
  const { job, resume, github } = VENN.circles;
  if (!inside(job, point, margin)) return false;
  const onResume = region === "proven" || region === "unbacked";
  const inCode = region === "proven" || region === "hidden";
  return (onResume ? inside(resume, point, margin) : outside(resume, point, margin)) && (inCode ? inside(github, point, margin) : outside(github, point, margin));
}

/** mulberry32, seeded with an FNV-1a hash of the text. */
function seeded(text: string): () => number {
  let state = 2166136261;
  for (let index = 0; index < text.length; index += 1) state = Math.imul(state ^ text.charCodeAt(index), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Dot extends Point {
  key: string;
  name: string;
  region: PlottedRegion;
  r: number;
}

export const dotRadius = (importance: JobRequirement["importance"]) => (importance === "required" ? 7 : 5);

/**
 * One dot per assessable requirement, at a deterministic spot inside its
 * region (seeded by the requirement's key), kept apart from earlier dots
 * when there's room.
 */
export function dotLayout(requirements: Pick<ThreeWayRequirement, "key" | "name" | "region" | "importance">[]): Dot[] {
  const dots: Dot[] = [];
  const { job } = VENN.circles;
  for (const item of [...requirements].sort((a, b) => a.key.localeCompare(b.key))) {
    if (item.region === "unassessable") continue;
    const region = item.region;
    const r = dotRadius(item.importance);
    const random = seeded(`${region}:${item.key}`);
    let spot: Point | null = null;
    for (let attempt = 0; attempt < 800 && !spot; attempt += 1) {
      const candidate = { x: job.x - VENN.radius + random() * VENN.radius * 2, y: job.y - VENN.radius + random() * VENN.radius * 2 };
      if (!inRegion(candidate, region, MARGIN + r - 5)) continue;
      // Keep a gap between dots; give it up late if the region is crowded.
      const gap = attempt < 600 ? r + 12 : 0;
      if (dots.some((dot) => distance(dot, candidate) < dot.r + gap)) continue;
      spot = candidate;
    }
    const at = spot ?? REGION_ANCHORS[region];
    dots.push({ key: item.key, name: item.name, region, r, x: Math.round(at.x * 10) / 10, y: Math.round(at.y * 10) / 10 });
  }
  return dots;
}

// ---------------------------------------------------------------------------
// Plain-text checklist (copied to the clipboard).

const REGION_TITLES: Record<ThreeWayRegion, string> = {
  proven: "Proven: lead with these",
  hidden: "Hidden strengths: add these to your resume",
  unbacked: "Unbacked claims: be ready to prove these",
  gap: "Gaps: learn or build these",
  unassessable: "Can't be checked on GitHub",
};

export const regionTitle = (region: ThreeWayRegion) => REGION_TITLES[region];

export function checklistText(result: ThreeWayMatchResult): string {
  const lines = [`Three-way match for @${result.username}`];
  const score = (value: number | null) => (value === null ? "n/a" : `${value}%`);
  lines.push(`GitHub fit ${score(result.scores.github)} · Resume coverage ${score(result.scores.resume)} · Evidence-backed fit ${score(result.scores.backed)}`);
  for (const region of Object.keys(REGION_ORDER) as ThreeWayRegion[]) {
    const items = result.requirements.filter((item) => item.region === region);
    if (items.length === 0) continue;
    lines.push("", `${REGION_TITLES[region]} (${items.length})`);
    for (const item of items) lines.push(`[ ] ${item.name}${item.importance === "preferred" ? " (nice to have)" : ""}: ${item.action}`);
  }
  return lines.join("\n");
}

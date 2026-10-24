import { type Canonical, canonicalizeRequirement, matchOne, normalizeTerm, requirementKey } from "@/lib/job-match";
import type {
  AnalysisResult,
  ProjectCheck,
  ResumeCheckResult,
  ResumeClaims,
  ResumeProjectClaim,
  SkillCheck,
  SkillDepth,
} from "@/lib/schemas";

/**
 * Checks resume claims against a GitHub report. Pure and deterministic: no
 * LLM sees the report here, so nothing in a resume can change a verdict.
 * Wording is deliberately fair: a skill without public code is "not visible
 * on GitHub" (it may come from private or company work), never "false".
 */

type Project = AnalysisResult["projects"][number];

const MAX_QUESTIONS = 6;
const MAX_MISSING = 8;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = (iso: string) => {
  const date = new Date(iso);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// ---------------------------------------------------------------------------
// Skills

/** Every repo with code evidence for a canonical skill (job match caps its list; depth needs all of them). */
function evidenceRepos(canonical: Canonical, report: AnalysisResult, fallback: string[]): string[] {
  const strong = (name: string) => report.technologies.find((technology) => technology.name.toLowerCase() === name.toLowerCase() && technology.strength === "strong")?.repos ?? [];
  switch (canonical.type) {
    case "technology":
    case "language":
      return strong(canonical.name).length > 0 ? strong(canonical.name) : fallback;
    case "group":
      return [...new Set(canonical.members.flatMap(strong))];
    case "practice": {
      const key = canonical.signalId === "tests" ? "tests" : canonical.signalId === "ci" ? "ci" : null;
      if (key) {
        const repos = report.projects.filter((project) => project.practices[key]).map((project) => project.name);
        if (repos.length > 0) return repos;
      }
      return fallback;
    }
    default:
      return fallback;
  }
}

function depthFor(repos: string[], report: AnalysisResult): Exclude<SkillDepth, "mentioned" | "not-visible" | "not-checkable"> {
  const byName = new Map(report.projects.map((project) => [project.name, project]));
  const original = repos.filter((repo) => (byName.get(repo)?.classification ?? "original") === "original");
  const practiced = repos.some((repo) => {
    const project = byName.get(repo);
    return project?.practices.tests && project.practices.ci;
  });
  if (original.length >= 2 && practiced) return "production";
  if (repos.length >= 2) return "repeated";
  return "once";
}

const DEPTH_NOTES: Record<SkillDepth, (repos: string[]) => string> = {
  production: (repos) => `Used across ${plural(repos.length, "repo")}, including one with tests and CI`,
  repeated: (repos) => `Used in ${plural(repos.length, "repo")}`,
  once: (repos) => (repos.length === 1 ? `Used in 1 repo (${repos[0]})` : "Evidenced in public code"),
  mentioned: () => "Only mentioned in READMEs or topics, not used in code",
  "not-visible": () => "Not visible on public GitHub (may come from private or work projects)",
  "not-checkable": () => "Can't be checked from GitHub",
};

export function checkSkill(name: string, report: AnalysisResult): SkillCheck {
  const requirement = { name, kind: "technology" as const, importance: "required" as const };
  const match = matchOne(requirement, report);
  const canonical = canonicalizeRequirement(requirement);
  let depth: SkillDepth;
  let repos: string[] = [];
  if (match.status === "demonstrated") {
    repos = evidenceRepos(canonical, report, match.repos);
    depth = depthFor(repos, report);
  } else if (match.status === "mentioned") {
    depth = "mentioned";
    repos = match.repos;
  } else if (match.status === "no-evidence") {
    // A tool can be named in READMEs without the practice it stands for being detected ("Docker" → containerization).
    const mentionedTool = report.technologies.find((technology) => technology.strength === "weak" && normalizeTerm(technology.name) === normalizeTerm(name));
    depth = mentionedTool ? "mentioned" : "not-visible";
    repos = mentionedTool?.repos ?? [];
  } else {
    depth = "not-checkable";
  }
  return { name, matchedAs: match.matchedAs, depth, repos: repos.slice(0, 6), note: DEPTH_NOTES[depth](repos) };
}

const BACKED: readonly SkillDepth[] = ["production", "repeated", "once"];

// ---------------------------------------------------------------------------
// Projects

/** Words that say nothing about which project it is. */
const GENERIC = new Set([
  "a", "an", "the", "my", "and", "of", "for", "with", "using", "based", "app", "application", "project", "projects", "website", "web", "site",
  "system", "platform", "tool", "simple", "basic", "mini", "personal", "full", "stack", "fullstack", "online", "management",
]);

/** "FinTrack-v2", "fin_track", "Fin Track App" → ["fin", "track", "v2"]; generic words removed. */
export function nameTokens(value: string): string[] {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0 && !GENERIC.has(token));
}

const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");

function overlap(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const set = new Set(b);
  return a.filter((token) => set.has(token)).length / a.length;
}

function claimedTechNames(claim: ResumeProjectClaim): string[] {
  return claim.technologies.map((name) => {
    const canonical = canonicalizeRequirement({ name, kind: "technology" });
    return "name" in canonical ? canonical.name.toLowerCase() : name.toLowerCase();
  });
}

/** 0–1: how likely `repo` is the resume's project. Exact or near-exact names dominate; description and tech overlap confirm. */
export function projectSimilarity(claim: ResumeProjectClaim, repo: Project): { score: number; nameScore: number; techScore: number } {
  const claimTokens = nameTokens(claim.name);
  const repoTokens = nameTokens(repo.name);
  const exact = squash(claim.name) === squash(repo.name) || (claimTokens.length > 0 && claimTokens.join("") === repoTokens.join(""));
  const nameScore = exact ? 1 : Math.min(overlap(claimTokens, repoTokens), overlap(repoTokens, claimTokens) + 0.25);
  const describedBy = nameTokens(`${repo.description ?? ""} ${repo.topics.join(" ")} ${repo.name}`);
  const textScore = overlap(nameTokens(`${claim.name} ${claim.summary}`), describedBy);
  const techs = claimedTechNames(claim);
  const techScore = overlap(techs, repo.technologies.map((technology) => technology.toLowerCase()));
  return { score: Math.min(1, nameScore * 0.7 + textScore * 0.15 + techScore * 0.15 + (exact ? 0.3 : 0)), nameScore, techScore };
}

/**
 * Pairs claimed projects with repos, best pairs first, each repo used once.
 * "strong": the names match. "possible": a partial name match backed by
 * description or technology overlap. Projects whose names are only generic
 * words ("Portfolio Website") need technology overlap too.
 */
export function matchProjects(claims: ResumeProjectClaim[], projects: Project[]): Map<number, { project: Project; confidence: "strong" | "possible" }> {
  const pairs: Array<{ claim: number; project: Project; score: number; confidence: "strong" | "possible" }> = [];
  claims.forEach((claim, index) => {
    const genericOnly = nameTokens(claim.name).length === 0;
    for (const project of projects) {
      const { score, nameScore, techScore } = projectSimilarity(claim, project);
      const nameOnlyGeneric = genericOnly && squash(claim.name) !== squash(project.name);
      if (nameOnlyGeneric && techScore < 0.5) continue;
      if (nameScore >= 0.99 || (nameScore >= 0.5 && score >= 0.6)) pairs.push({ claim: index, project, score, confidence: "strong" });
      else if ((score >= 0.45 && (nameScore > 0 || techScore >= 0.5)) || (genericOnly && techScore >= 0.75)) {
        // A generic name ("Web App") can still be found by its stack, but only as a likely match.
        pairs.push({ claim: index, project, score: Math.max(score, techScore * 0.5), confidence: "possible" });
      }
    }
  });
  pairs.sort((a, b) => b.score - a.score || a.project.name.localeCompare(b.project.name));
  const matched = new Map<number, { project: Project; confidence: "strong" | "possible" }>();
  const used = new Set<string>();
  for (const pair of pairs) {
    if (matched.has(pair.claim) || used.has(pair.project.name)) continue;
    matched.set(pair.claim, { project: pair.project, confidence: pair.confidence });
    used.add(pair.project.name);
  }
  return matched;
}

function techStatus(name: string, project: Project, report: AnalysisResult): ProjectCheck["technologies"][number] {
  const canonical = canonicalizeRequirement({ name, kind: "technology" });
  const inRepo = (tech: string) => project.technologies.some((item) => item.toLowerCase() === tech.toLowerCase());
  const mentionedHere = (tech: string) =>
    report.technologies.some((item) => item.name.toLowerCase() === tech.toLowerCase() && item.strength === "weak" && item.repos.includes(project.name));
  switch (canonical.type) {
    case "technology":
      return { name, matchedAs: canonical.name, status: inRepo(canonical.name) ? "in-code" : mentionedHere(canonical.name) ? "mentioned" : "absent" };
    case "group": {
      const member = canonical.members.find(inRepo);
      return { name, matchedAs: member ?? canonical.name, status: member ? "in-code" : "absent" };
    }
    case "language": {
      const language = report.technologies.find((item) => item.category === "language" && item.name.toLowerCase() === canonical.name.toLowerCase());
      return { name, matchedAs: canonical.name, status: language?.repos.includes(project.name) ? "in-code" : "absent" };
    }
    case "practice":
      if (canonical.signalId === "tests") return { name, matchedAs: canonical.name, status: project.practices.tests ? "in-code" : "absent" };
      if (canonical.signalId === "ci") return { name, matchedAs: canonical.name, status: project.practices.ci ? "in-code" : "absent" };
      return { name, matchedAs: canonical.name, status: "not-checkable" };
    default:
      return { name, matchedAs: null, status: "not-checkable" };
  }
}

export function authorshipFor(project: Project): NonNullable<ProjectCheck["authorship"]> {
  if (project.classification === "fork") return { status: "fork", text: "A fork of someone else's repository" };
  if (project.classification === "tutorial") return { status: "tutorial", text: "Looks like a tutorial or practice project" };
  if (project.commits === null || project.authoredShare === null) return { status: "unknown", text: "GitHub couldn't attribute the commits, so authorship is unknown" };
  const percent = Math.round(project.authoredShare * 100);
  if (project.commits < 5) {
    return { status: "too-few-commits", text: `Only ${plural(project.commits, "commit")}${percent === 100 ? ", all theirs" : ""}: too few to tell how it was built` };
  }
  if (project.authoredShare >= 0.75) return { status: "mostly-theirs", text: `Built mostly by them (${percent}% of ${project.commits} commits)` };
  if (project.authoredShare >= 0.3) return { status: "team", text: `Team project: they wrote ${percent}% of ${project.commits} commits` };
  return { status: "mostly-others", text: `Mostly others' work: they wrote ${percent}% of ${project.commits} commits` };
}

export function timelineFor(claim: ResumeProjectClaim, project: Project): ProjectCheck["timeline"] {
  const from = claim.year ?? claim.endYear;
  const to = claim.endYear ?? claim.year;
  if (from === null || to === null) return null;
  const created = new Date(project.createdAt);
  const lastPush = project.pushedAt ? new Date(project.pushedAt) : created;
  const label = from === to ? String(from) : `${from}–${to}`;
  if (created.getUTCFullYear() > to) {
    return { status: "mismatch", text: `Resume dates it ${label}; the repo was created in ${monthYear(project.createdAt)} (it may have been uploaded later)` };
  }
  if (lastPush.getUTCFullYear() < from) {
    return { status: "mismatch", text: `Resume dates it ${label}; the repo's last activity was in ${monthYear(lastPush.toISOString())}` };
  }
  return { status: "consistent", text: `Repo activity (${monthYear(project.createdAt)} – ${monthYear(lastPush.toISOString())}) fits ${label}` };
}

export function checkProject(claim: ResumeProjectClaim, match: { project: Project; confidence: "strong" | "possible" } | undefined, report: AnalysisResult): ProjectCheck {
  if (!match) return { claim, match: null, technologies: [], authorship: null, timeline: null, backed: false };
  const { project, confidence } = match;
  const technologies = claim.technologies.map((name) => techStatus(name, project, report));
  const checkable = technologies.filter((item) => item.status !== "not-checkable");
  const inCode = checkable.filter((item) => item.status === "in-code").length;
  const ownWork = !["fork", "tutorial", "mostly-others"].includes(authorshipFor(project).status);
  return {
    claim,
    match: { repo: project.name, url: project.url, confidence },
    technologies,
    authorship: authorshipFor(project),
    timeline: timelineFor(claim, project),
    backed: ownWork && (checkable.length === 0 || inCode * 2 >= checkable.length),
  };
}

// ---------------------------------------------------------------------------
// Interview questions and the whole check

function interviewQuestions(skills: SkillCheck[], projects: ProjectCheck[]): ResumeCheckResult["interviewQuestions"] {
  const questions: ResumeCheckResult["interviewQuestions"] = [];
  for (const project of projects) {
    if (project.match && project.timeline?.status === "mismatch") {
      questions.push({ question: `Your resume dates ${project.claim.name} differently from its GitHub history. How did the project evolve, and when did you build the core of it?`, reason: project.timeline.text });
    }
  }
  for (const project of projects) {
    if (!project.match) questions.push({ question: `We couldn't find ${project.claim.name} on your public GitHub. Can you walk us through it, and where does the code live?`, reason: "No matching public repository" });
  }
  for (const project of projects) {
    if (project.authorship?.status === "team" || project.authorship?.status === "mostly-others") {
      questions.push({ question: `${project.claim.name} has several contributors. Which parts did you build yourself?`, reason: project.authorship.text });
    }
  }
  for (const skill of skills) {
    if (skill.depth === "not-visible") questions.push({ question: `Your resume lists ${skill.name}, but no public code uses it. Where have you used it, and what did you build with it?`, reason: skill.note });
  }
  for (const skill of skills) {
    if (skill.depth === "mentioned") questions.push({ question: `${skill.name} appears in your READMEs but not in your code. How deep is your hands-on experience with it?`, reason: skill.note });
  }
  return questions.slice(0, MAX_QUESTIONS);
}

export function checkResume(
  claims: ResumeClaims,
  report: AnalysisResult,
  extraction: ResumeCheckResult["extraction"],
  detectedUsername: string | null = null,
): ResumeCheckResult {
  // One check per distinct skill ("ReactJS" and "React" are the same claim).
  const seen = new Set<string>();
  const skills = claims.skills
    .filter((name) => {
      const key = requirementKey({ name, kind: "technology" });
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((name) => checkSkill(name, report));

  const matches = matchProjects(claims.projects, report.projects);
  const projects = claims.projects.map((claim, index) => checkProject(claim, matches.get(index), report));

  const claimedKeys = new Set([...claims.skills, ...claims.projects.flatMap((project) => project.technologies)].map((name) => requirementKey({ name, kind: "technology" })));
  const missingFromResume = report.technologies
    .filter((technology) => technology.strength === "strong" && technology.repos.length >= 2 && !claimedKeys.has(requirementKey({ name: technology.name, kind: "technology" })))
    .sort((a, b) => b.repos.length - a.repos.length || a.name.localeCompare(b.name))
    .slice(0, MAX_MISSING)
    .map((technology) => ({ name: technology.name, repos: technology.repos.slice(0, 4) }));

  const backedSkills = skills.filter((skill) => BACKED.includes(skill.depth));
  const notVisibleSkills = skills.filter((skill) => skill.depth === "mentioned" || skill.depth === "not-visible");
  const notCheckableSkills = skills.filter((skill) => skill.depth === "not-checkable");
  const order: Record<SkillDepth, number> = { production: 0, repeated: 1, once: 2, mentioned: 3, "not-visible": 4, "not-checkable": 5 };
  const sortSkills = (items: SkillCheck[]) => [...items].sort((a, b) => order[a.depth] - order[b.depth] || b.repos.length - a.repos.length || a.name.localeCompare(b.name));
  const backedProjects = projects.filter((project) => project.backed).length;

  return {
    username: report.profile.username,
    analyzedAt: report.meta.analyzedAt,
    summary: {
      checkable: backedSkills.length + notVisibleSkills.length + projects.length,
      backed: backedSkills.length + backedProjects,
      notVisible: notVisibleSkills.length + (projects.length - backedProjects),
      notCheckable: notCheckableSkills.length + claims.experience.length,
    },
    skills: { backed: sortSkills(backedSkills), notVisible: sortSkills(notVisibleSkills), notCheckable: sortSkills(notCheckableSkills) },
    missingFromResume,
    projects,
    experience: claims.experience,
    interviewQuestions: interviewQuestions(skills, projects),
    extraction,
    detectedUsername,
  };
}

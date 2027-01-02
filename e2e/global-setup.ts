import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { SCORING_VERSION } from "../src/engine";
// The frozen sample, not the live landing one: the e2e scenarios (repos, job
// match gaps, proofs) are written against its data, and a demo refresh must not move them.
import frozenReport from "../src/lib/__tests__/fixtures/sample-report.json";
import landingReport from "../src/demo/demo-report";
import { locateProof, PROOF_VERSION, type ProofClaim, type ProofFiles, snippetUrl } from "../src/lib/proof";
import { PROOF_TTL_MS } from "../src/lib/proof-cache";
import { buildXray, XRAY_VERSION } from "../src/lib/xray";
import { XRAY_TTL_MS } from "../src/lib/xray-cache";
import { mixQuestions, pickSnippet, projectQuestions, templateOutline, templateQuestion, vivaAnswerContext, VIVA_VERSION, withPermalink } from "../src/lib/viva";
import { VIVA_TTL_MS } from "../src/lib/viva-cache";
import demoMilestones from "../src/demo/demo-milestones.json";
import { type CommitMoment, MILESTONES_VERSION, type Milestones, wantedMilestones } from "../src/lib/milestones";
import { MILESTONES_TTL_MS } from "../src/lib/milestones-cache";
import { originStory } from "../src/lib/origin-story";
import { snapshotSignals } from "../src/lib/score-explain";
import { analysisResultSchema } from "../src/lib/schemas";
import { hashResumeText } from "../src/lib/resume-claims-cache";
import { normalizeResumeText, redactContactDetails, stripInstructions } from "../src/lib/resume-text";
import { RESUME_EXTRACTOR_VERSION } from "../src/services/ai/resume-claims";
import { CACHED_USER, E2E_DATABASE_URL, E2E_PORT, EXPIRED_RECRUITER_TOKEN, LEGACY_USER, LEGACY_VERSION, DELETABLE_SESSION_TOKEN, OTHER_RECRUITER_LINK_ID, OTHER_ROADMAP_ID, REMOVED_USER, RESUME_TEXT_FIXTURE, SECOND_USER, STORAGE_STATE } from "./config";

/**
 * README captures (`npm run screenshots`, `npm run demo:video`) show the landing page's
 * sample, scored by the current engine, so no picture carries a score the engine no longer gives.
 */
const capturing = Boolean(process.env.SCREENSHOTS || process.env.DEMO);
const demoReport = capturing ? (landingReport as unknown as typeof frozenReport) : frozenReport;

/** Resets the e2e database, seeds a signed-in user and two cached reports, and writes the session cookie. */
export default async function globalSetup() {
  const host = new URL(E2E_DATABASE_URL).hostname;
  // This truncates every table. Never point it at a real database.
  if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(host)) {
    throw new Error(`Refusing to reset non-local database host "${host}". Set E2E_DATABASE_URL to a throwaway Postgres.`);
  }

  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL, DIRECT_URL: E2E_DATABASE_URL },
  });

  const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE "ProfileOptOut", "SkillRoadmap", "VivaSet", "ProofSet", "XraySet", "MilestoneSet", "ResumeClaimSet", "AnalysisHistory", "InterviewQuestionSet", "JobRequirementSet", "ScoreSnapshot", "ProfileChunk", "Analysis", "RateLimitBucket", "Session", "User" CASCADE',
    );

    const user = await prisma.user.create({
      data: { googleId: "e2e-google-id", email: "e2e@example.com", name: "Erin Tester", avatar: null },
    });
    // Someone else's roadmap: the signed-in user must get a 404 for it.
    const other = await prisma.user.create({ data: { googleId: "e2e-other-google-id", email: "other@example.com", name: "Other Person", avatar: null } });
    await prisma.skillRoadmap.create({
      data: {
        id: OTHER_ROADMAP_ID,
        userId: other.id,
        username: CACHED_USER,
        title: "Someone else's plan",
        source: "job",
        requirements: [{ name: "Rust", kind: "language", importance: "required", onResume: false, target: true }],
      },
    });

    // Someone else's recruiter link, and an expired one.
    await prisma.recruiterLink.create({
      data: { id: OTHER_RECRUITER_LINK_ID, token: "e2eOtherRecruiterLink0", userId: other.id, username: CACHED_USER, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    await prisma.recruiterLink.create({
      data: { token: EXPIRED_RECRUITER_TOKEN, userId: other.id, username: CACHED_USER, expiresAt: new Date(Date.now() - 1_000) },
    });

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1_000);
    await prisma.session.create({
      data: { userId: user.id, tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt },
    });

    const leaving = await prisma.user.create({ data: { googleId: "e2e-leaving-google-id", email: "leaving@example.com", name: "Leah Leaving", avatar: null } });
    await prisma.session.create({
      data: { userId: leaving.id, tokenHash: createHash("sha256").update(DELETABLE_SESSION_TOKEN).digest("hex"), expiresAt },
    });
    await prisma.profileOptOut.create({ data: { username: REMOVED_USER } });

    const now = new Date();
    const far = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1_000);
    // "Fix my profile" as the engine would plan it for two of the demo's repos.
    const workflow = "name: CI\non:\n  push:\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: pytest\n";
    const fixPlan = {
      before: demoReport.score,
      after: demoReport.score + 5,
      points: 2.8,
      steps: [
        {
          repo: "kernel-log-root-cause-analyzer",
          url: "https://github.com/sanjay7978/kernel-log-root-cause-analyzer",
          branch: "main",
          kind: "ci",
          ecosystem: "python",
          effortMinutes: 10,
          gain: 1.5,
          scoreAfter: demoReport.score + 4,
          signals: [{ id: "ci", label: "Continuous integration", delta: 1.5 }],
          file: { path: ".github/workflows/ci.yml", content: workflow, mode: "create" },
        },
        {
          repo: "Notes-Keeper",
          url: "https://github.com/sanjay7978/Notes-Keeper",
          branch: "main",
          kind: "license",
          ecosystem: "node",
          effortMinutes: 2,
          gain: 1.3,
          scoreAfter: demoReport.score + 5,
          signals: [{ id: "license", label: "Open-source license", delta: 1.3 }],
          file: null,
        },
      ],
    };
    const base = {
      ...demoReport,
      scoring: { ...demoReport.scoring, version: SCORING_VERSION },
      fixPlan: capturing ? landingReport.fixPlan : fixPlan,
      meta: { ...demoReport.meta, scoringVersion: SCORING_VERSION, analyzedAt: now.toISOString() },
    };
    // A synthetic second profile with a different shape, so comparisons and role weighting show real differences.
    const factors: Record<string, number> = { repositoryQuality: 0.5, projectComplexity: 0.45, skillDiversity: 0.7, activity: 1, engineeringPractices: 1 };
    const categories = base.scoring.categories.map((category) => ({
      ...category,
      score: Math.min(category.max, Math.round(category.score * (factors[category.id] ?? 1) + (category.id === "engineeringPractices" ? 4 : 0))),
    }));
    const second = {
      ...base,
      score: categories.reduce((total, category) => total + category.score, 0),
      scoring: { ...base.scoring, categories },
      profile: { ...base.profile, username: SECOND_USER, name: "Fixture Developer", url: `https://github.com/${SECOND_USER}` },
      // No contribution calendar: Year in code shows only the timeline.
      activity: null,
      // Analyzed before "Fix my profile" existed: the overview falls back to estimated next steps.
      fixPlan: undefined,
    };
    // A report that was still being written when its owner removed it.
    const removed = { ...second, profile: { ...second.profile, username: REMOVED_USER } };
    for (const report of [base, second, removed]) {
      await prisma.analysis.create({
        data: {
          username: report.profile.username.toLowerCase(),
          scoringVersion: SCORING_VERSION,
          result: report as unknown as Prisma.InputJsonValue,
          createdAt: now,
          expiresAt: far,
        },
      });
    }
    const legacy = {
      ...second,
      scoring: { ...second.scoring, version: LEGACY_VERSION },
      profile: { ...second.profile, username: LEGACY_USER, url: `https://github.com/${LEGACY_USER}` },
      meta: { ...second.meta, scoringVersion: LEGACY_VERSION },
    };
    await prisma.analysis.create({
      data: {
        username: LEGACY_USER,
        scoringVersion: LEGACY_VERSION,
        result: legacy as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(0),
      },
    });
    if (base.profile.username.toLowerCase() !== CACHED_USER) throw new Error("the frozen sample report no longer matches CACHED_USER");

    // The sample resume's claims, as a grounded LLM extraction would cache them.
    const resumeText = redactContactDetails(stripInstructions(normalizeResumeText(readFileSync(RESUME_TEXT_FIXTURE, "utf8"))).text);
    await prisma.resumeClaimSet.create({
      data: {
        textHash: hashResumeText(resumeText),
        extractorVersion: RESUME_EXTRACTOR_VERSION,
        source: "gemini",
        droppedCount: 0,
        expiresAt: far,
        claims: {
          skills: ["JavaScript", "React", "Node.js", "Express", "PostgreSQL", "Python", "Docker", "Kubernetes", "Leadership"],
          projects: [
            { name: "Kernel Log Analyzer", summary: "Root-cause analysis of Linux kernel logs in Python, with pytest tests.", technologies: ["Python", "pytest"], year: 2026, endYear: null },
            { name: "Bakery AI Agent", summary: "Ordering assistant for a bakery.", technologies: ["Express", "Gemini", "PostgreSQL"], year: 2026, endYear: null },
            { name: "FinTrack", summary: "Personal finance tracker.", technologies: ["React", "Node.js"], year: 2024, endYear: null },
            { name: "Chat App", summary: "Real-time chat.", technologies: ["Socket.io", "Redis"], year: 2025, endYear: null },
          ],
          experience: [
            { title: "Software Engineering Intern", organization: "Example Labs", kind: "internship", startYear: 2025, endYear: 2025 },
            { title: "B.E. Computer Science", organization: null, kind: "education", startYear: 2022, endYear: 2026 },
          ],
        },
      },
    });

    // Score history: an earlier analysis 8 points lower, before Tailwind CSS showed up in code.
    const categoryScores = Object.fromEntries(base.scoring.categories.map((category) => [category.id, category.score]));
    const technologies = base.technologies
      .filter((technology) => technology.strength === "strong" && technology.category !== "language")
      .map((technology) => technology.name)
      .sort();
    // With evidence per signal: the earlier one had no tests in kernel-log-root-cause-analyzer, so the timeline explains the gain.
    const latestSignals = snapshotSignals(analysisResultSchema.parse(base));
    const earlierSignals = {
      ...latestSignals,
      tests: { p: latestSignals.tests.p - 1, e: latestSignals.tests.e.filter(([repo]) => repo !== "kernel-log-root-cause-analyzer") },
    };
    const day = 24 * 60 * 60 * 1_000;
    const olderCategories = { ...categoryScores, repositoryQuality: categoryScores.repositoryQuality - 5, skillDiversity: categoryScores.skillDiversity - 3 };
    const olderTechnologies = technologies.filter((name) => name !== "Tailwind CSS");
    await prisma.scoreSnapshot.createMany({
      data: [
        {
          username: CACHED_USER,
          analyzedAt: new Date(now.getTime() - 60 * day),
          scoringVersion: SCORING_VERSION,
          score: base.score - 8,
          categories: olderCategories,
          technologies: olderTechnologies,
          originalRepos: base.repoStats.original - 2,
          signals: earlierSignals,
        },
        {
          username: CACHED_USER,
          analyzedAt: now,
          scoringVersion: SCORING_VERSION,
          score: base.score,
          categories: categoryScores,
          technologies,
          originalRepos: base.repoStats.original,
          signals: latestSignals,
        },
        // Recorded before the timeline stored evidence: only totals can be compared.
        { username: SECOND_USER, analyzedAt: new Date(now.getTime() - 30 * day), scoringVersion: SCORING_VERSION, score: base.score - 8, categories: olderCategories, technologies: olderTechnologies, originalRepos: base.repoStats.original - 2 },
        // Analyzed once: nothing to compare yet, so its report shows no timeline.
        { username: LEGACY_USER, analyzedAt: now, scoringVersion: LEGACY_VERSION, score: base.score, categories: categoryScores, technologies, originalRepos: base.repoStats.original },
        { username: SECOND_USER, analyzedAt: now, scoringVersion: SCORING_VERSION, score: base.score, categories: categoryScores, technologies, originalRepos: base.repoStats.original },
      ],
    });

    // "Show me the code" proofs, as if read from GitHub (the e2e server has no token).
    const commit = "e2e0c0ffee1234567890abcdef1234567890abcd";
    const proofs: Array<{ repo: string; claim: ProofClaim; files: ProofFiles; explanation?: string }> = [
      {
        repo: "Notes-Keeper",
        claim: { kind: "tech", name: "React" },
        files: {
          commit,
          root: [{ name: "package.json", type: "blob" }],
          trees: {},
          texts: {
            "package.json": '{\n  "name": "notes-keeper",\n  "scripts": {\n    "dev": "vite"\n  },\n  "dependencies": {\n    "react": "^17.0.2",\n    "react-dom": "^17.0.2"\n  }\n}\n',
          },
        },
      },
      {
        repo: "kernel-log-root-cause-analyzer",
        claim: { kind: "tests" },
        files: {
          commit,
          root: [{ name: "tests", type: "tree" }],
          trees: { tests: [{ name: "test_analyzer.py", type: "blob" }, { name: "test_parser.py", type: "blob" }] },
          texts: { "tests/test_analyzer.py": 'from modules.analyzer import analyze\n\ndef test_groups_oom_events():\n    result = analyze("memory")\n    assert result.subsystem == "memory"\n' },
        },
        explanation: "These `pytest` tests run the analyzer on a sample log and check that it reports the `memory` subsystem.",
      },
    ];
    if (capturing) {
      // The landing sample's first React project is this repository, so the recording shows its real manifest.
      const manifest = readFileSync("package.json", "utf8");
      proofs.push({ repo: "DEV-PULSE", claim: { kind: "tech", name: "React" }, files: { commit, root: [{ name: "package.json", type: "blob" }], trees: {}, texts: { "package.json": manifest } } });
    }
    for (const proof of proofs) {
      const project = base.projects.find((item) => item.name === proof.repo);
      if (!project) throw new Error(`the frozen sample report no longer has ${proof.repo}`);
      const located = locateProof(proof.claim, proof.files);
      await prisma.proofSet.create({
        data: {
          username: CACHED_USER,
          repo: proof.repo,
          claim: proof.claim.kind === "tech" ? `tech:${proof.claim.name}` : proof.claim.kind,
          version: PROOF_VERSION,
          commit,
          payload: { repoUrl: project.url, found: located.found, snippets: located.snippets.map((snippet) => ({ ...snippet, url: snippetUrl(project.url, commit, snippet) })) } as unknown as Prisma.InputJsonValue,
          explanation: proof.explanation ?? null,
          explanationSource: proof.explanation ? "gemini" : null,
          expiresAt: new Date(Date.now() + PROOF_TTL_MS),
        },
      });
    }

    // Commit dates for Year in code: each milestone a few days into its project, except Gemini, which the history couldn't date.
    // The tests' commit has a hostile message and no readable lines; every other one shows three.
    const seededMoment = (key: string): CommitMoment =>
      key === "tests"
        ? { message: '<img src=x onerror="document.title=1"> first tests', snippet: null }
        : { message: `add ${key}`, snippet: { path: "package.json", lines: [{ n: 4, text: '  "dependencies": {', hit: false }, { n: 5, text: '    "express": "^4.21.2",', hit: true }, { n: 6, text: '    "pg": "^8.13.1"', hit: true }] } };
    const seededDates: Milestones = capturing
      ? demoMilestones
      : Object.fromEntries(wantedMilestones(analysisResultSchema.parse(base)).map(({ repo, keys }) => {
          const started = Date.parse(base.projects.find((item) => item.name === repo)!.createdAt);
          return [repo, Object.fromEntries(keys.map((key, index) => [key, key === "tech:Gemini" ? null : { date: new Date(started + (index + 1) * 86_400_000).toISOString().slice(0, 10), commit, moment: seededMoment(key) }]))];
        }));
    // "Then vs now": a snippet of the first and the latest project, months apart.
    if (!capturing) {
      const ends = originStory(analysisResultSchema.parse(base), seededDates).ends!;
      for (const [repo, date, name] of [[ends.first, "2026-01-05", "first"], [ends.latest, "2026-09-20", "latest"]]) {
        const text = [`function ${name}(items) {`, "  if (items.length === 0) return null;", '  return items.map((item) => item.name).join(", ");', "}"];
        seededDates[repo] = { ...seededDates[repo], code: { date, commit, moment: { message: null, snippet: { path: `src/${name}.js`, lines: text.map((line, index) => ({ n: index + 10, text: line, hit: false })) } } } };
      }
    }
    for (const [repo, events] of Object.entries(seededDates)) {
      await prisma.milestoneSet.create({ data: { username: CACHED_USER, repo, version: MILESTONES_VERSION, payload: { events, failed: [] } as unknown as Prisma.InputJsonValue, expiresAt: new Date(Date.now() + MILESTONES_TTL_MS) } });
    }

    // Repo X-rays: two real trees (bakery-ai-agent draws four boxes; Notes-Keeper is too small to draw).
    const xrays = [
      {
        repo: "bakery-ai-agent",
        paths: ["backend/database.js", "backend/gemini.js", "backend/index.js", "backend/menu.js", "backend/openrouter.js", "backend/seed.js", "data/menu.csv", "frontend/app.js", "frontend/index.html", "frontend/styles.css", "package.json", "README.md"],
        texts: { "package.json": JSON.stringify({ dependencies: { "@google/generative-ai": "^0.24.1", express: "^4.21.2", openai: "^6.42.0", pg: "^8.13.1" } }) },
      },
      { repo: "Notes-Keeper", paths: ["index.html", "src/index.jsx", "src/components/App.jsx", "src/components/Note.jsx", "public/styles.css", "vite.config.js"], texts: { "package.json": JSON.stringify({ dependencies: { react: "^17.0.2" } }) } },
    ];
    for (const item of xrays) {
      const project = base.projects.find((entry) => entry.name === item.repo);
      if (!project) throw new Error(`the frozen sample report no longer has ${item.repo}`);
      const xray = buildXray({ commit, paths: item.paths.map((path) => ({ path, type: "blob" as const })), texts: item.texts }, project.technologies);
      await prisma.xraySet.create({
        data: {
          username: CACHED_USER,
          repo: item.repo,
          version: XRAY_VERSION,
          commit,
          payload: { repoUrl: project.url, xray } as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + XRAY_TTL_MS),
        },
      });
    }

    // AI Viva: two template questions about real-looking Python from kernel-log-root-cause-analyzer, as if read at the commit above, then project questions from the report.
    const vivaProject = base.projects.find((item) => item.name === "kernel-log-root-cause-analyzer");
    if (!vivaProject) throw new Error("the frozen sample report no longer has kernel-log-root-cause-analyzer");
    const vivaReport = analysisResultSchema.parse(base);
    const codeQuestions = Object.entries(VIVA_SOURCES).map(([path, text]) => {
      const snippet = pickSnippet(path, text, vivaProject.technologies);
      if (!snippet) throw new Error(`The viva fixture ${path} produced no snippet`);
      const question = {
        repo: vivaProject.name,
        question: templateQuestion(snippet, vivaProject.name),
        focus: "strength" as const,
        outline: templateOutline(snippet),
        source: "template" as const,
        snippet: withPermalink(snippet, vivaProject.url, commit),
      };
      return { ...question, answerContext: vivaAnswerContext(question, vivaReport) };
    });
    const vivaQuestions = mixQuestions(codeQuestions, projectQuestions(vivaReport)).slice(0, 5);
    await prisma.vivaSet.create({
      data: {
        username: CACHED_USER,
        version: VIVA_VERSION,
        analyzedAt: now,
        commitByRepo: { [vivaProject.name]: commit },
        questions: vivaQuestions as unknown as Prisma.InputJsonValue,
        source: "rules",
        expiresAt: new Date(Date.now() + VIVA_TTL_MS),
      },
    });

    mkdirSync(dirname(STORAGE_STATE), { recursive: true });
    writeFileSync(
      STORAGE_STATE,
      JSON.stringify({
        cookies: [
          {
            name: "session_token",
            value: token,
            domain: "localhost",
            path: "/",
            expires: Math.floor(expiresAt.getTime() / 1_000),
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          },
        ],
        origins: [{ origin: `http://localhost:${E2E_PORT}`, localStorage: [] }],
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

/** Source files for the seeded viva: each is over 30 lines, with named functions to ask about. */
const VIVA_SOURCES: Record<string, string> = {
  "modules/analyzer.py": `import re
from collections import defaultdict

PANIC_PATTERN = re.compile(r"Kernel panic - not syncing: (?P<reason>.+)")
OOM_PATTERN = re.compile(r"Out of memory: Killed process (?P<pid>\\d+)")
SUBSYSTEMS = ("memory", "scheduler", "filesystem", "network")


class RootCause:
    def __init__(self, subsystem, reason, line_no):
        self.subsystem = subsystem
        self.reason = reason
        self.line_no = line_no


def classify_event(line):
    if OOM_PATTERN.search(line):
        return "memory"
    if "soft lockup" in line:
        return "scheduler"
    if "EXT4-fs error" in line:
        return "filesystem"
    return None


def group_by_subsystem(events):
    grouped = defaultdict(list)
    for event in events:
        grouped[event.subsystem].append(event)
    return grouped


def analyze(log_text):
    events = []
    for line_no, line in enumerate(log_text.splitlines(), start=1):
        try:
            subsystem = classify_event(line)
            if subsystem is None:
                continue
            panic = PANIC_PATTERN.search(line)
            reason = panic.group("reason") if panic else line.strip()
            events.append(RootCause(subsystem, reason, line_no))
        except re.error:
            continue
    grouped = group_by_subsystem(events)
    if not grouped:
        return None
    worst = max(grouped, key=lambda name: len(grouped[name]))
    return grouped[worst][0]
`,
  "modules/parser.py": `from datetime import datetime, timezone

TIMESTAMP_FORMAT = "%b %d %H:%M:%S"
MAX_LINE_LENGTH = 2048


class ParseError(Exception):
    pass


def parse_timestamp(raw, year):
    try:
        parsed = datetime.strptime(raw.strip(), TIMESTAMP_FORMAT)
    except ValueError as error:
        raise ParseError(f"bad timestamp: {raw!r}") from error
    return parsed.replace(year=year, tzinfo=timezone.utc)


def split_entry(line):
    if len(line) > MAX_LINE_LENGTH:
        raise ParseError("line too long")
    head, _, message = line.partition(" kernel: ")
    return head, message


def read_entries(path, year):
    entries = []
    with open(path, encoding="utf-8", errors="replace") as handle:
        for line in handle:
            try:
                head, message = split_entry(line.rstrip("\\n"))
                entries.append((parse_timestamp(head[:15], year), message))
            except ParseError:
                continue
    return entries


def window_around(entries, index, size=5):
    start = max(0, index - size)
    return entries[start : index + size + 1]
`,
};

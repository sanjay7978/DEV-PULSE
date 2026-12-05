import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { SCORING_VERSION } from "../src/engine";
import demoReport from "../src/demo/demo-report.json";
import { locateProof, PROOF_VERSION, type ProofClaim, type ProofFiles, snippetUrl } from "../src/lib/proof";
import { PROOF_TTL_MS } from "../src/lib/proof-cache";
import { buildXray, XRAY_VERSION } from "../src/lib/xray";
import { XRAY_TTL_MS } from "../src/lib/xray-cache";
import { hashResumeText } from "../src/lib/resume-claims-cache";
import { normalizeResumeText, redactContactDetails, stripInstructions } from "../src/lib/resume-text";
import { RESUME_EXTRACTOR_VERSION } from "../src/services/ai/resume-claims";
import { CACHED_USER, E2E_DATABASE_URL, E2E_PORT, OTHER_ROADMAP_ID, RESUME_TEXT_FIXTURE, SECOND_USER, STORAGE_STATE } from "./config";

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
      'TRUNCATE "SkillRoadmap", "ProofSet", "XraySet", "ResumeClaimSet", "AnalysisHistory", "InterviewQuestionSet", "JobRequirementSet", "ScoreSnapshot", "ProfileChunk", "Analysis", "RateLimitBucket", "Session", "User" CASCADE',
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

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1_000);
    await prisma.session.create({
      data: { userId: user.id, tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt },
    });

    const now = new Date();
    const far = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1_000);
    // "Fix my profile" as the engine would plan it for two of the demo's repos.
    const workflow = "name: CI\non:\n  push:\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: pytest\n";
    const fixPlan = {
      before: demoReport.score,
      after: demoReport.score + 5,
      steps: [
        {
          repo: "kernel-log-root-cause-analyzer",
          url: "https://github.com/sanjay7978/kernel-log-root-cause-analyzer",
          branch: "main",
          kind: "ci",
          ecosystem: "python",
          effortMinutes: 10,
          gain: 4,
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
          gain: 1,
          scoreAfter: demoReport.score + 5,
          signals: [{ id: "license", label: "Open-source license", delta: 1.3 }],
          file: null,
        },
      ],
    };
    const base = { ...demoReport, fixPlan, meta: { ...demoReport.meta, scoringVersion: SCORING_VERSION, analyzedAt: now.toISOString() } };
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
      // No contribution calendar: Wrapped tells the quiet-year story.
      activity: null,
      // Analyzed before "Fix my profile" existed: the overview falls back to estimated next steps.
      fixPlan: undefined,
    };
    for (const report of [base, second]) {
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
    if (base.profile.username.toLowerCase() !== CACHED_USER) throw new Error("demo-report.json no longer matches CACHED_USER");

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
    await prisma.scoreSnapshot.createMany({
      data: [
        {
          username: CACHED_USER,
          analyzedAt: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1_000),
          scoringVersion: SCORING_VERSION,
          score: base.score - 8,
          categories: { ...categoryScores, repositoryQuality: categoryScores.repositoryQuality - 5, skillDiversity: categoryScores.skillDiversity - 3 },
          technologies: technologies.filter((name) => name !== "Tailwind CSS"),
          originalRepos: base.repoStats.original - 2,
        },
        { username: CACHED_USER, analyzedAt: now, scoringVersion: SCORING_VERSION, score: base.score, categories: categoryScores, technologies, originalRepos: base.repoStats.original },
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
    for (const proof of proofs) {
      const project = base.projects.find((item) => item.name === proof.repo);
      if (!project) throw new Error(`demo-report.json no longer has ${proof.repo}`);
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
      if (!project) throw new Error(`demo-report.json no longer has ${item.repo}`);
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

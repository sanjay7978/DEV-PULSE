import { describe, expect, it } from "vitest";
import { analyzeProfile, CATEGORY_MAX, SCORING_CONFIG } from "../index";
import { isDescriptiveMessage } from "../scoring";
import type { MergedPullRequest, RecentCommit } from "../types";
import { NOW, profile, provenRepo, weeklyContributions } from "./fixtures";

const signalOf = (result: ReturnType<typeof analyzeProfile>, id: string) =>
  result.categories.flatMap((category) => category.signals).find((item) => item.id === id)!;
const pr = (repo: string, stars: number, mergedBy: string | null = "maintainer"): MergedPullRequest => ({
  repo,
  owner: repo.split("/")[0],
  stars,
  mergedAt: "2026-08-01T00:00:00Z",
  mergedBy,
});

describe("weights", () => {
  it("total 100, and every category's signals add up to its maximum", () => {
    expect(Object.values(CATEGORY_MAX).reduce((sum, value) => sum + value, 0)).toBe(100);
    const result = analyzeProfile(profile([provenRepo("shop")]), NOW);
    for (const category of result.categories) {
      expect(category.signals.reduce((sum, item) => sum + item.maxPoints, 0), category.id).toBe(category.max);
    }
  });

  it("awards full integration breadth points for the eight supported capabilities", () => {
    const packages = ["express", "socket.io", "next-auth", "stripe", "bullmq", "pg", "openai"];
    const project = provenRepo("full-app", {
      files: { packageJson: JSON.stringify({ dependencies: Object.fromEntries(packages.map((name) => [name, "1.0.0"])) }) },
      samples: { "src/server.ts": packages.map((name) => `import "${name}";`).join("\n") },
      rootEntries: [{ name: "terraform", type: "tree" }],
    });
    const signal = signalOf(analyzeProfile(profile([project]), NOW), "integration-breadth");
    expect(signal.evidence).toHaveLength(8);
    expect(signal.points).toBe(signal.maxPoints);
  });

  it("makes merged external PRs the strongest single signal", () => {
    const all = Object.values(SCORING_CONFIG.points).flatMap((group) => Object.entries(group as Record<string, number>));
    const strongest = all.sort((a, b) => b[1] - a[1])[0];
    expect(strongest[0]).toBe("external-prs");
  });
});

describe("bounded signals can reach full points", () => {
  it("a contribution every week of the year earns the whole consistency signal", () => {
    const result = analyzeProfile(profile([provenRepo("shop")], { contributions: weeklyContributions(52) }), NOW);
    expect(signalOf(result, "consistency").points).toBe(SCORING_CONFIG.points.activity.consistency);
    const most = analyzeProfile(profile([provenRepo("shop")], { contributions: weeklyContributions(40) }), NOW);
    expect(signalOf(most, "consistency").points).toBeLessThan(SCORING_CONFIG.points.activity.consistency);
  });
});

describe("merged pull requests to others' repos", () => {
  const score = (pullRequests: MergedPullRequest[] | null) =>
    signalOf(analyzeProfile(profile([provenRepo("shop")], { mergedPullRequests: pullRequests }), NOW), "external-prs");

  it("counts PRs someone else merged into an established repo", () => {
    const one = score([pr("vercel/next.js", 120_000)]);
    expect(one.points).toBeGreaterThan(4);
    expect(one.evidence[0].detail).toBe("vercel/next.js: 1 merged PR(s), 120,000 stars");
    expect(score([pr("vercel/next.js", 120_000), pr("vercel/next.js", 120_000)]).points).toBe(one.points);
  });

  it("ignores PRs into the user's own repos, and ones they merged themselves", () => {
    expect(score([pr("dev/shop", 100)]).points).toBe(0);
    const selfMerged = score([pr("friend/app", 100, "dev"), pr("other/lib", 100, "dependabot[bot]")]);
    expect(selfMerged.points).toBe(0);
    expect(selfMerged.notes?.map((note) => note.detail)).toEqual(["friend/app: merged by you or a bot, not counted", "other/lib: merged by you or a bot, not counted"]);
  });

  it("caps PRs into tiny repos at one established repo's worth", () => {
    const farm = score(Array.from({ length: 20 }, (_, index) => pr(`friend${index}/throwaway`, 0)));
    expect(farm.points).toBeLessThanOrEqual(score([pr("vercel/next.js", 120_000)]).points);
  });

  it("says when pull requests couldn't be read", () => {
    expect(score(null).notes?.[0].detail).toBe("Pull requests could not be read");
  });
});

describe("commit messages", () => {
  it("tells descriptive messages from filler", () => {
    for (const message of ["update", "fix", "final", "asdf", "Update README.md", "Add files via upload", "wip", "initial commit", "fixed bug", "..."]) {
      expect(isDescriptiveMessage(message), message).toBe(false);
    }
    for (const message of ["Reserve stock before payment", "Fix off-by-one in pagination cursor", "Add rate limit to login route"]) {
      expect(isDescriptiveMessage(message), message).toBe(true);
    }
  });

  it("scores the owner's recent messages, a small sample in proportion", () => {
    const commits = (messages: string[], author = "dev"): RecentCommit[] =>
      messages.map((message, index) => ({ at: `2026-10-${String(index + 1).padStart(2, "0")}T00:00:00Z`, message, author, ci: null }));
    const good = Array.from({ length: 12 }, (_, index) => `Add order webhook number ${index}`);
    const full = signalOf(analyzeProfile(profile([provenRepo("shop", { recentCommits: commits(good) })]), NOW), "commit-messages");
    expect(full.points).toBe(SCORING_CONFIG.points.engineeringPractices["commit-messages"]);

    const lazy = signalOf(analyzeProfile(profile([provenRepo("shop", { recentCommits: commits(Array(12).fill("update")) })]), NOW), "commit-messages");
    expect(lazy.points).toBe(0);
    expect(lazy.notes?.[0].detail).toBe('"update" says little about the change');

    const few = signalOf(analyzeProfile(profile([provenRepo("shop", { recentCommits: commits(good.slice(0, 3)) })]), NOW), "commit-messages");
    expect(few.points).toBeLessThan(full.points / 2);

    // Someone else's good messages don't count for the owner.
    const borrowed = signalOf(analyzeProfile(profile([provenRepo("shop", { recentCommits: commits(good, "someone") })]), NOW), "commit-messages");
    expect(borrowed.points).toBe(0);
  });
});

describe("long-lived projects", () => {
  const lifespan = (overrides: Parameters<typeof provenRepo>[1]) => signalOf(analyzeProfile(profile([provenRepo("shop", overrides)]), NOW), "lifespan");

  it("needs the owner's commits both 90+ days before the last push and after", () => {
    expect(lifespan({ earlyAuthoredCommits: 10, authoredCommitCount: 30 }).points).toBeGreaterThan(0);
    // Everything early, nothing since: an old project that stopped, not one that lived on.
    expect(lifespan({ earlyAuthoredCommits: 30, authoredCommitCount: 30 }).points).toBe(0);
    expect(lifespan({ earlyAuthoredCommits: 0, authoredCommitCount: 30 }).points).toBe(0);
  });

  it("never counts the profile README repo", () => {
    const readme = signalOf(analyzeProfile(profile([provenRepo("dev", { earlyAuthoredCommits: 10, authoredCommitCount: 30 })]), NOW), "lifespan");
    expect(readme.points).toBe(0);
  });

  it("falls back to the creation-to-push span at half when authored commits are unknown", () => {
    const unknown = lifespan({ earlyAuthoredCommits: null });
    expect(unknown.evidence[0].detail).toMatch(/authorship unknown, counted at half/);
  });
});

describe("maintenance", () => {
  it("counts releases or tags, and closed issues", () => {
    const signal = (overrides: Parameters<typeof provenRepo>[1]) => signalOf(analyzeProfile(profile([provenRepo("shop", overrides)]), NOW), "maintenance");
    expect(signal({}).points).toBe(0);
    expect(signal({ tags: 1 }).points).toBe(0);
    expect(signal({ releases: 2, closedIssues: 5 }).evidence[0].detail).toBe("2 release(s), 5 closed issues");
    expect(signal({ releases: 2, closedIssues: 5 }).points).toBeGreaterThan(signal({ tags: 3 }).points);
  });
});

import type { FixKind } from "@/engine/fix-kinds";
import type { FixPlanDto } from "@/lib/schemas";

/**
 * Words and links for the "Fix my profile" steps. Pure: the engine decides
 * the steps and their gains (src/engine/fix-plan.ts); this only says them and
 * points at the place on GitHub where each one is done.
 */

export type FixStepDto = FixPlanDto["steps"][number];

export interface FixLink {
  href: string;
  label: string;
}

const KIND_LABELS: Record<FixKind, string> = {
  tests: "Tests",
  "test-runner": "Test runner",
  ci: "CI",
  types: "Type checking",
  docker: "Docker",
  license: "License",
  readme: "README",
  demo: "Live demo",
  about: "About",
};

export function fixKindLabel(kind: FixKind): string {
  return KIND_LABELS[kind];
}

export function fixTitle(step: FixStepDto): string {
  const { repo } = step;
  switch (step.kind) {
    case "tests":
      return `Add a first test to ${repo}`;
    case "test-runner":
      return step.ecosystem === "python" ? `Set up pytest in ${repo}` : `Set up Vitest in ${repo}`;
    case "ci":
      return `Build and test ${repo} on every push`;
    case "types":
      return step.ecosystem === "python" ? `Turn on mypy in ${repo}` : `Turn on type checking in ${repo}`;
    case "docker":
      return `Add a Dockerfile to ${repo}`;
    case "license":
      return `Add a license to ${repo}`;
    case "readme":
      if (step.file?.mode === "replace") return `Replace the template README in ${repo}`;
      if (step.file?.mode === "append") return `Add setup and how-it-works sections to the ${repo} README`;
      return `Write a README for ${repo}`;
    case "demo":
      return `Deploy ${repo} and link the live demo`;
    case "about":
      return `Describe ${repo} and add topics`;
  }
}

export function fixDetail(step: FixStepDto): string {
  switch (step.kind) {
    case "tests":
      return "Commit the starter file, then swap the placeholder for a test of one real function. The score needs at least two test files with real test cases.";
    case "test-runner":
      return step.ecosystem === "python"
        ? "A pytest.ini makes pytest a detected testing tool, which also covers the testing skill area."
        : "Commit the config, then run npm install --save-dev vitest and add a test script. Vitest then counts as your testing tool.";
    case "ci":
      return "A GitHub Actions workflow that runs a real command. Fix the commands if your build differs, and keep it green.";
    case "types":
      return step.ecosystem === "python"
        ? "A mypy config marks the project as type-checked. Run mypy once and fix what it finds."
        : "A tsconfig with checkJs type-checks your JavaScript without a rewrite. Run npx tsc once and fix what it finds.";
    case "docker":
      return "One Dockerfile shows the project builds and runs the same anywhere. Check the start command matches your app.";
    case "license":
      return "GitHub's license picker adds the file in one commit. Without a license, nobody may legally reuse the code.";
    case "readme":
      return step.file?.mode === "append"
        ? "Paste these sections at the end of the README and fill each one in. Headings, a setup block and real prose are what count."
        : "Commit this outline and fill each section in. A template README makes the repo count at 30%; a real one counts in full.";
    case "demo":
      return "Deploy it (Vercel, Netlify or GitHub Pages), then paste the URL as the Website under the ⚙ next to About.";
    case "about":
      return "Use the ⚙ next to About: a one-line description of 15+ characters and a few topics.";
  }
}

function branchOf(step: FixStepDto): string {
  return encodeURIComponent(step.branch ?? "main");
}

/** Where the step is done: GitHub's new-file editor prefilled with the file, the editor, the license picker, or the repo page. */
export function fixLink(step: FixStepDto): FixLink {
  const base = step.url.replace(/\/+$/, "");
  const branch = branchOf(step);
  if (step.kind === "license") {
    return { href: `${base}/community/license/new?branch=${branch}&template=mit`, label: "Pick a license on GitHub" };
  }
  if (!step.file) return { href: base, label: "Open the repo on GitHub" };
  if (step.file.mode !== "create") {
    return { href: `${base}/edit/${branch}/${step.file.path.split("/").map(encodeURIComponent).join("/")}`, label: "Edit the README on GitHub" };
  }
  const query = `filename=${encodeURIComponent(step.file.path)}&value=${encodeURIComponent(step.file.content)}`;
  return { href: `${base}/new/${branch}?${query}`, label: "Create the file on GitHub" };
}

/** "+2 Tests, +1.3 Skill areas": the signals a step moved, biggest first. */
export function fixSignalText(step: FixStepDto): string[] {
  return step.signals.filter((signal) => signal.delta > 0).map((signal) => `${signal.label} +${signal.delta}`);
}

/** "+1.4 points with this change". Older plans only know the rounded score, so they say that instead. */
export function fixPlanSummary(plan: FixPlanDto): string {
  const count = plan.steps.length;
  const changes = count === 1 ? "this change" : `these ${count} changes`;
  return plan.points === undefined ? `${plan.before} → ${plan.after} with ${changes}` : `+${plan.points} points with ${changes}`;
}

/** How the gains relate to the whole-number score on the page. */
export function fixPlanNote(plan: FixPlanDto): string {
  if (plan.points === undefined) return "These gains are rounded to whole points. Re-analyze the profile to see them unrounded.";
  const shown = plan.after === plan.before ? `stays at ${plan.before}` : `goes from ${plan.before} to ${plan.after}`;
  return `Measured by re-running the scoring engine with each change applied. The score shown rounds each category, so it ${shown}.`;
}

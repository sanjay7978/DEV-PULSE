import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { githubUsernameSchema } from "@/lib/schemas";

const profile = z.object({
  username: githubUsernameSchema,
  stack: z.string().trim().min(1),
  accountAge: z.enum(["under-2-years", "2-to-5-years", "over-5-years"]),
  contributionPattern: z.enum(["applications", "libraries", "external-contributions", "mixed", "sparse"]),
  coverage: z.enum(["sparse", "moderate", "extensive"]),
  evidence: z.array(z.string().url().refine((link) => {
    if (!URL.canParse(link)) return false;
    const url = new URL(link);
    return url.origin === "https://github.com" && !url.username && !url.password;
  })).min(1),
});

const manifestSchema = z.object({
  observedOn: z.string().date(),
  selection: z.string().trim().min(1),
  profiles: z.array(profile).length(40),
}).superRefine(({ profiles }, context) => {
  const usernames = new Set(profiles.map(({ username }) => username.toLowerCase()));
  if (usernames.size !== profiles.length) {
    context.addIssue({ code: "custom", path: ["profiles"], message: "Each GitHub account must appear once" });
  }
  for (const dimension of ["stack", "accountAge", "contributionPattern", "coverage"] as const) {
    if (new Set(profiles.map((item) => item[dimension])).size < 3) {
      context.addIssue({ code: "custom", path: ["profiles"], message: `Include at least three distinct values for ${dimension}` });
    }
  }
});

const [, , inputPath, outputDir] = process.argv;
if (!inputPath || !outputDir) throw new Error("Usage: npm run eval:score:packet -- <sample.json> <output-directory>");
const { observedOn, selection, profiles } = manifestSchema.parse(JSON.parse(readFileSync(inputPath, "utf8")));
const ordered = [...profiles].sort((a, b) => a.username.localeCompare(b.username));
const reviewer = [
  "# Blinded score review",
  "",
  `Use evidence visible on ${observedOn}. Rate each profile independently using the DevPulse calibration rubric. Record evidence links and limits in your notes. Keep the completed sheet private until both reviewers submit their ratings.`,
  "",
  ...ordered.flatMap(({ username, evidence }) => [
    `## @${username}`,
    "",
    `- [GitHub profile](https://github.com/${username})`,
    ...evidence.map((url) => `- <${url}>`),
    "",
  ]),
].join("\n");

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, "reviewer-packet.md"), reviewer, { flag: "wx" });
writeFileSync(join(outputDir, "ratings.csv"), ["username,human_level,labeler,notes", ...ordered.map(({ username }) => `${username},,,`), ""].join("\n"), { flag: "wx" });
writeFileSync(join(outputDir, "organizer-manifest.json"), JSON.stringify({ observedOn, selection, profiles: ordered }, null, 2) + "\n", { flag: "wx" });
console.log("Share reviewer-packet.md and a separate copy of ratings.csv with each reviewer. Keep organizer-manifest.json private until ratings are collected.");

import { sortedLanguages } from "@/lib/languages";
import type { AnalysisResult } from "@/lib/schemas";
import { sanitizeUntrusted } from "@/services/ai/prompt";

/**
 * Chunks for the "Ask this profile" index. Pure.
 *
 * - "fact" chunks are written by DevPulse from the report: classifications,
 *   code-backed technologies, score evidence. Trusted.
 * - "readme" chunks are the developer's own README text (and repo
 *   descriptions), split by heading. Self-reported, untrusted, and labelled so.
 */

export type ChunkKind = "fact" | "readme";

export interface Chunk {
  kind: ChunkKind;
  repo: string | null;
  heading: string | null;
  text: string;
}

export const MAX_CHUNK_CHARS = 1_200;
export const MAX_CHUNKS_PER_REPO = 8;
export const MAX_README_CHUNKS = 80;
export const MAX_README_REPOS = 12;
const MIN_SECTION_CHARS = 60;

const CLASSIFICATION: Record<AnalysisResult["repositories"][number]["classification"], string> = {
  original: "original work",
  tutorial: "a tutorial or boilerplate project (discounted)",
  "low-authorship": "mostly written by other people (discounted)",
  fork: "a fork (not counted)",
  empty: "empty (not counted)",
};

/** Cleans untrusted text line by line, keeping line breaks (they carry structure). */
function cleanLines(text: string, maxLineLength = 500): string {
  return text
    .split(/\r?\n/)
    .map((line) => sanitizeUntrusted(line, maxLineLength) ?? "")
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Drops markdown noise that carries no information: badges, images, HTML, link targets. */
export function stripMarkdownNoise(markdown: string): string {
  return markdown
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/```[\s\S]*?```/g, (block) => (block.length > 600 ? "" : block))
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/[ \t]+/g, " ");
}

function splitLong(text: string): string[] {
  if (text.length <= MAX_CHUNK_CHARS) return [text];
  const parts: string[] = [];
  let current = "";
  for (const paragraph of text.split(/\n{2,}/)) {
    const pieces = paragraph.length > MAX_CHUNK_CHARS ? paragraph.match(new RegExp(`[\\s\\S]{1,${MAX_CHUNK_CHARS}}`, "g")) ?? [] : [paragraph];
    for (const piece of pieces) {
      if (current && current.length + piece.length + 2 > MAX_CHUNK_CHARS) {
        parts.push(current);
        current = "";
      }
      current = current ? `${current}\n\n${piece}` : piece;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** README → heading-scoped chunks of at most MAX_CHUNK_CHARS, untrusted text cleaned. */
export function readmeChunks(repo: string, markdown: string): Chunk[] {
  const sections: { heading: string | null; body: string[] }[] = [{ heading: null, body: [] }];
  for (const line of stripMarkdownNoise(markdown).split(/\r?\n/)) {
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) sections.push({ heading: heading[1], body: [] });
    else sections[sections.length - 1].body.push(line);
  }

  const chunks: Chunk[] = [];
  for (const section of sections) {
    const body = cleanLines(section.body.join("\n"));
    if (body.length < MIN_SECTION_CHARS) continue;
    const heading = section.heading ? sanitizeUntrusted(section.heading, 120) : null;
    for (const part of splitLong(body)) {
      chunks.push({ kind: "readme", repo, heading, text: part });
      if (chunks.length >= MAX_CHUNKS_PER_REPO) return chunks;
    }
  }
  return chunks;
}

/** Repos worth indexing READMEs for: counted ones first, in report order (best evidence first). */
export function readmeRepos(report: AnalysisResult): string[] {
  return report.repositories.filter((repo) => repo.weight > 0).slice(0, MAX_README_REPOS).map((repo) => repo.name);
}

/** Trusted facts from the report: a profile summary, one chunk per score category, one per repo. */
export function factChunks(report: AnalysisResult): Chunk[] {
  const languages = sortedLanguages(report.languageShare)
    .filter(([, share]) => share >= 1)
    .map(([language, share]) => `${language} ${share}%`)
    .join(", ");
  const areas = Object.entries(report.techByCategory)
    .filter(([, names]) => names.length > 0)
    .map(([area, names]) => `${area}: ${names.join(", ")}`)
    .join("; ");
  const mentioned = report.technologies.filter((technology) => technology.strength === "weak").map((technology) => technology.name);
  const { repoStats } = report;

  const chunks: Chunk[] = [
    {
      kind: "fact",
      repo: null,
      heading: "Profile summary",
      text: [
        `DevPulse score ${report.score}/100 (scoring v${report.scoring.version}).`,
        `${repoStats.total} public repositories: ${repoStats.original} original, ${repoStats.tutorial} tutorial/boilerplate, ${repoStats.lowAuthorship} mostly by others, ${repoStats.forks} forks, ${repoStats.empty} empty.`,
        languages ? `Languages by code share: ${languages}.` : "",
        areas ? `Technologies with code evidence (dependencies, config files, CI): ${areas}.` : "No technologies with code evidence.",
        mentioned.length > 0 ? `Mentioned only in READMEs or topics (no code evidence): ${mentioned.join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    },
  ];

  for (const category of report.scoring.categories) {
    const signals = category.signals
      .map((signal) => {
        const evidence = signal.evidence.slice(0, 6).map((item) => (item.repo === "(profile)" ? item.detail : `${item.repo}: ${item.detail}`));
        return `${signal.label} ${signal.points}/${signal.maxPoints}${evidence.length > 0 ? ` (${evidence.join("; ")})` : ""}`;
      })
      .join(". ");
    chunks.push({ kind: "fact", repo: null, heading: `Score: ${category.label}`, text: cleanLines(`${category.label}: ${category.score}/${category.max}. ${signals}.`, 1_500) });
  }

  const evidenceByRepo = new Map<string, string[]>();
  for (const signal of report.scoring.categories.flatMap((category) => category.signals)) {
    for (const item of signal.evidence) {
      if (item.repo === "(profile)") continue;
      evidenceByRepo.set(item.repo, [...(evidenceByRepo.get(item.repo) ?? []), `${signal.label}: ${item.detail}`]);
    }
  }

  for (const repo of report.repositories) {
    const technologies = repo.technologies.length > 0 ? `Code-backed technologies: ${repo.technologies.join(", ")}.` : "No code-backed technologies detected.";
    const evidence = evidenceByRepo.get(repo.name) ?? [];
    chunks.push({
      kind: "fact",
      repo: repo.name,
      heading: `Repository ${repo.name}`,
      text: cleanLines(
        [
          `${repo.name} is ${CLASSIFICATION[repo.classification]}, counted at ${Math.round(repo.weight * 100)}%.`,
          repo.reasons.length > 0 ? `Reasons: ${repo.reasons.join("; ")}.` : "",
          repo.language ? `Primary language: ${repo.language}.` : "",
          technologies,
          `${repo.stars} stars, ${repo.forks} forks.`,
          evidence.length > 0 ? `Score evidence: ${evidence.slice(0, 8).join("; ")}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
        1_500,
      ),
    });
    // The description is the developer's own words: index it as self-reported, never as a fact.
    const description = sanitizeUntrusted(repo.description, 300);
    if (description) chunks.push({ kind: "readme", repo: repo.name, heading: "Repository description", text: description });
  }

  return chunks;
}

/** All chunks for a profile: facts first, then README chunks up to the cap. */
export function buildChunks(report: AnalysisResult, readmes: Map<string, string>): Chunk[] {
  const readme: Chunk[] = [];
  for (const repo of readmeRepos(report)) {
    const text = readmes.get(repo);
    if (text) readme.push(...readmeChunks(repo, text));
    if (readme.length >= MAX_README_CHUNKS) break;
  }
  return [...factChunks(report), ...readme.slice(0, MAX_README_CHUNKS)];
}

/** Text that gets embedded and full-text indexed: heading, repo, and body together. */
export function chunkSearchText(chunk: Chunk): string {
  return [chunk.repo, chunk.heading, chunk.text].filter(Boolean).join("\n");
}

/** Reciprocal-rank fusion of ranked id lists (k = 60, the usual default). */
export function reciprocalRankFusion(lists: number[][], k = 60): { id: number; score: number }[] {
  const scores = new Map<number, number>();
  for (const list of lists) {
    list.forEach((id, index) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + index + 1)));
  }
  return [...scores.entries()].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score || a.id - b.id);
}

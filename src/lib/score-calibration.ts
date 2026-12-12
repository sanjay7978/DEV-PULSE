import { SCORE_LEVELS, type ScoreLevel, scoreLevel } from "@/lib/score-level";

/**
 * Score calibration against human judgement. Pure: parses the hand labels in
 * eval/score-labels/labels.csv, and compares them with engine scores
 * (Spearman rank correlation, band-match accuracy, a confusion matrix, the
 * biggest disagreements). `scripts/eval-score.mts` does the I/O.
 */

export const LABEL_COLUMNS = ["username", "human_level", "labeler", "notes"] as const;

export interface LabelRow {
  username: string;
  level: ScoreLevel;
  labeler: string;
  notes: string;
  /** 1-based line in the CSV, for error messages. */
  line: number;
}

/** One CSV line into fields: commas inside double quotes stay, "" is a quote. */
export function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      fields.push(field);
      field = "";
    } else field += char;
  }
  fields.push(field);
  return fields.map((value) => value.trim());
}

export function levelByLabel(label: string): ScoreLevel | null {
  return SCORE_LEVELS.find((level) => level.label.toLowerCase() === label.trim().toLowerCase()) ?? null;
}

/**
 * Parses the labels file. Blank lines and lines starting with "#" are
 * comments. The header must be exactly LABEL_COLUMNS. A row with an unknown
 * level or no username is reported, never guessed.
 */
export function parseLabels(text: string): { rows: LabelRow[]; errors: string[] } {
  const rows: LabelRow[] = [];
  const errors: string[] = [];
  let header: string[] | null = null;
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    if (raw.trim() === "" || raw.trimStart().startsWith("#")) return;
    const fields = splitCsvLine(raw);
    if (!header) {
      header = fields.map((field) => field.toLowerCase());
      if (header.join(",") !== LABEL_COLUMNS.join(",")) errors.push(`line ${line}: the header must be ${LABEL_COLUMNS.join(",")}`);
      return;
    }
    const [username = "", levelText = "", labeler = "", notes = ""] = fields;
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(username)) {
      errors.push(`line ${line}: "${username}" is not a GitHub username`);
      return;
    }
    const level = levelByLabel(levelText);
    if (!level) {
      errors.push(`line ${line}: human_level must be one of ${SCORE_LEVELS.map((item) => item.label).join(", ")}, not "${levelText}"`);
      return;
    }
    if (!labeler) {
      errors.push(`line ${line}: a reviewer identifier is required`);
      return;
    }
    const key = JSON.stringify([username.toLowerCase(), labeler.toLowerCase()]);
    if (seen.has(key)) {
      errors.push(`line ${line}: reviewer "${labeler}" already labeled "${username}"`);
      return;
    }
    seen.add(key);
    rows.push({ username, level, labeler, notes, line });
  });
  if (!header && rows.length === 0) errors.push("the file has no header");
  return { rows, errors };
}

export interface LabelledProfile {
  username: string;
  /** The median of the labels' levels (the lower one when there are two middles). */
  level: ScoreLevel;
  labels: number;
  /** Levels between the most and least generous labeler; 0 when they agree. */
  spread: number;
}

/** One entry per username (case-insensitive), several labelers combined by median. */
export function combineLabels(rows: LabelRow[]): LabelledProfile[] {
  const byUser = new Map<string, LabelRow[]>();
  for (const row of rows) byUser.set(row.username.toLowerCase(), [...(byUser.get(row.username.toLowerCase()) ?? []), row]);
  return [...byUser.values()]
    .map((group) => {
      const indices = group.map((row) => SCORE_LEVELS.indexOf(row.level)).sort((a, b) => a - b);
      return {
        username: group[0].username,
        level: SCORE_LEVELS[indices[Math.floor((indices.length - 1) / 2)]],
        labels: group.length,
        spread: indices[indices.length - 1] - indices[0],
      };
    })
    .sort((a, b) => a.username.localeCompare(b.username));
}

/** Ranks from 1, ties sharing their average rank. */
export function ranks(values: number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const result = new Array<number>(values.length);
  for (let start = 0; start < order.length; ) {
    let end = start;
    while (end + 1 < order.length && order[end + 1].value === order[start].value) end += 1;
    const rank = (start + end) / 2 + 1;
    for (let index = start; index <= end; index += 1) result[order[index].index] = rank;
    start = end + 1;
  }
  return result;
}

/** Spearman's rank correlation (Pearson on tie-averaged ranks); null below 3 pairs or with no variation. */
export function spearman(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null;
  const rx = ranks(xs);
  const ry = ranks(ys);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const mx = mean(rx);
  const my = mean(ry);
  let covariance = 0;
  let vx = 0;
  let vy = 0;
  for (let index = 0; index < rx.length; index += 1) {
    covariance += (rx[index] - mx) * (ry[index] - my);
    vx += (rx[index] - mx) ** 2;
    vy += (ry[index] - my) ** 2;
  }
  return vx === 0 || vy === 0 ? null : covariance / Math.sqrt(vx * vy);
}

export interface ScoredProfile {
  username: string;
  score: number;
  categories: Array<{ label: string; score: number; max: number }>;
}

export interface Disagreement {
  username: string;
  human: string;
  engine: string;
  score: number;
  /** Points between the score and the human level's range (0 inside it). */
  distance: number;
  /** Levels apart; positive when the engine is more generous. */
  levels: number;
  categories: Array<{ label: string; score: number; max: number }>;
}

export interface CalibrationReport {
  profiles: number;
  spearman: number | null;
  bandAccuracy: number;
  doubleReviewedProfiles: number;
  reviewersExactAgreement: number | null;
  reviewersWithinOneLevel: number | null;
  withinOneLevel: number;
  /** confusion[human][engine], in SCORE_LEVELS order. */
  confusion: number[][];
  levels: string[];
  /** Mean signed levels (engine − human): positive = the engine is generous. */
  bias: number;
  disagreements: Disagreement[];
}

export const MAX_DISAGREEMENTS = 10;

function distanceToBand(score: number, level: ScoreLevel): number {
  if (score < level.min) return level.min - score;
  if (score > level.max) return score - level.max;
  return 0;
}

export function calibrate(labels: LabelledProfile[], scored: ScoredProfile[]): CalibrationReport {
  const scoreOf = new Map(scored.map((item) => [item.username.toLowerCase(), item]));
  const pairs = labels.flatMap((label) => {
    const item = scoreOf.get(label.username.toLowerCase());
    return item ? [{ label, item, human: SCORE_LEVELS.indexOf(label.level), engine: SCORE_LEVELS.indexOf(scoreLevel(item.score)) }] : [];
  });
  const confusion = SCORE_LEVELS.map(() => SCORE_LEVELS.map(() => 0));
  for (const pair of pairs) confusion[pair.human][pair.engine] += 1;
  const n = pairs.length;
  const reviewed = pairs.filter(({ label }) => label.labels >= 2);
  const disagreements = pairs
    .map((pair) => ({
      username: pair.item.username,
      human: pair.label.level.label,
      engine: scoreLevel(pair.item.score).label,
      score: pair.item.score,
      distance: distanceToBand(pair.item.score, pair.label.level),
      levels: pair.engine - pair.human,
      categories: pair.item.categories,
    }))
    .filter((item) => item.distance > 0)
    .sort((a, b) => b.distance - a.distance || a.username.localeCompare(b.username))
    .slice(0, MAX_DISAGREEMENTS);
  return {
    profiles: n,
    doubleReviewedProfiles: reviewed.length,
    reviewersExactAgreement: reviewed.length === 0 ? null : reviewed.filter(({ label }) => label.spread === 0).length / reviewed.length,
    reviewersWithinOneLevel: reviewed.length === 0 ? null : reviewed.filter(({ label }) => label.spread <= 1).length / reviewed.length,
    spearman: spearman(pairs.map((pair) => pair.human), pairs.map((pair) => pair.item.score)),
    bandAccuracy: n === 0 ? 0 : pairs.filter((pair) => pair.human === pair.engine).length / n,
    withinOneLevel: n === 0 ? 0 : pairs.filter((pair) => Math.abs(pair.human - pair.engine) <= 1).length / n,
    confusion,
    levels: SCORE_LEVELS.map((level) => level.label),
    bias: n === 0 ? 0 : pairs.reduce((sum, pair) => sum + (pair.engine - pair.human), 0) / n,
    disagreements,
  };
}

const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;
const fixed = (value: number | null, digits = 2) => (value === null ? "n/a" : value.toFixed(digits));

export function renderMarkdown(report: CalibrationReport, meta: { date: string; scoringVersion: string; skipped: string[] }): string {
  const lines = [
    `# Score calibration, ${meta.date}`,
    "",
    `Scoring version ${meta.scoringVersion}. ${report.profiles} labelled profile(s).`,
    "",
    "| Metric | Value |",
    "|---|---|",
    `| Profiles with two or more reviewers | ${report.doubleReviewedProfiles} |`,
    `| Reviewer agreement (all same level) | ${report.reviewersExactAgreement === null ? "n/a" : pct(report.reviewersExactAgreement)} |`,
    `| Reviewer agreement (all within one level) | ${report.reviewersWithinOneLevel === null ? "n/a" : pct(report.reviewersWithinOneLevel)} |`,
    `| Spearman correlation (human level vs score) | ${fixed(report.spearman)} |`,
    `| Band match (same level) | ${pct(report.bandAccuracy)} |`,
    `| Within one level | ${pct(report.withinOneLevel)} |`,
    `| Bias (engine − human, levels) | ${report.bias >= 0 ? "+" : ""}${fixed(report.bias)} |`,
    "",
    "## Confusion matrix",
    "",
    "Rows: human level. Columns: engine level.",
    "",
    `| Human \\ Engine | ${report.levels.join(" | ")} |`,
    `|---|${report.levels.map(() => "---:").join("|")}|`,
    ...report.confusion.map((row, index) => `| ${report.levels[index]} | ${row.join(" | ")} |`),
    "",
    "## Biggest disagreements",
    "",
  ];
  if (report.disagreements.length === 0) lines.push("None: every score falls inside its human level's range.");
  for (const item of report.disagreements) {
    lines.push(
      `- **${item.username}**: human ${item.human}, engine ${item.engine} (${item.score}, ${item.distance} points outside, ${item.levels > 0 ? "engine more generous" : "engine stricter"}). ` +
        item.categories.map((category) => `${category.label} ${category.score}/${category.max}`).join(", "),
    );
  }
  if (meta.skipped.length > 0) lines.push("", "## Skipped", "", ...meta.skipped.map((reason) => `- ${reason}`));
  return `${lines.join("\n")}\n`;
}

export const README_START = "<!-- score-calibration:start -->";
export const README_END = "<!-- score-calibration:end -->";

/** The README's calibration block, from the latest result or a placeholder. */
export function readmeBlock(report: CalibrationReport | null, meta?: { date: string; scoringVersion: string; file: string }): string {
  const body =
    !report || !meta || report.profiles === 0
      ? [
          "_No calibration run yet._ Add hand labels to `eval/score-labels/labels.csv` (one row per profile: `username,human_level,labeler,notes`; levels Beginner, Developing, Intermediate, Strong, Exceptional), then run `npm run eval:score`. This block is rewritten from the latest result.",
        ]
      : [
          `Latest run: ${meta.date}, scoring version ${meta.scoringVersion}, ${report.profiles} labelled profiles ([full result](${meta.file})).`,
          "",
          "| Spearman | Band match | Within one level | Bias (levels) |",
          "|---:|---:|---:|---:|",
          `| ${fixed(report.spearman)} | ${pct(report.bandAccuracy)} | ${pct(report.withinOneLevel)} | ${report.bias >= 0 ? "+" : ""}${fixed(report.bias)} |`,
        ];
  return [README_START, ...body, README_END].join("\n");
}

/** Replaces the block between the markers; the text is returned unchanged if they're missing. */
export function replaceReadmeBlock(readme: string, block: string): string {
  const start = readme.indexOf(README_START);
  const end = readme.indexOf(README_END);
  if (start === -1 || end === -1 || end < start) return readme;
  return readme.slice(0, start) + block + readme.slice(end + README_END.length);
}

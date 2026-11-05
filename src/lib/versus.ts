import { achievements, achievementSummary, OWN_SHARE } from "@/lib/achievements";
import { type DevCard, devCard } from "@/lib/dev-card";
import { improvementPlan } from "@/lib/improvement-plan";
import type { AnalysisResult } from "@/lib/schemas";
import { wrappedStats, WRAPPED_DAYS } from "@/lib/wrapped";

/**
 * Versus mode: two developers, six rounds, a winner. Pure and deterministic,
 * and symmetric: swapping the fighters mirrors the result. Every round is
 * decided by numbers the report already proves (score categories, own
 * original repos, strong technologies, the calendar, achievements), and each
 * fighter gets an evidence line saying why.
 */

export const START_HP = 100;
export const MIN_DAMAGE = 8;
export const MAX_DAMAGE = 30;
export const DRAW_DAMAGE = 4;
/** Two shares closer than this are even, unless the tie-break settles it. */
export const DRAW_MARGIN = 0.05;

export type Side = 0 | 1;

export const ROUND_IDS = ["quality", "practices", "complexity", "range", "consistency", "achievements"] as const;
export type RoundId = (typeof ROUND_IDS)[number];

export interface Fighter {
  username: string;
  name: string;
  slug: string;
  score: number;
  card: DevCard;
}

export interface RoundSide {
  /** 0–1, the share of the round's maximum. */
  share: number;
  /** What the round shows, e.g. "18/25" or "212 days". */
  display: string;
  evidence: string;
}

export interface Round {
  id: RoundId;
  number: number;
  title: string;
  /** Lower-case name for the summary sentence. */
  short: string;
  sides: [RoundSide, RoundSide];
  winner: Side | null;
  /** How the round was settled. */
  decidedBy: "margin" | "tie-break" | "draw";
  tieBreak: string | null;
  /** Damage taken by each fighter this round. */
  damage: [number, number];
  /** HP after this round. */
  hp: [number, number];
}

export interface VersusResult {
  fighters: [Fighter, Fighter];
  rounds: Round[];
  /** Rounds won by A, rounds won by B, draws. */
  tally: [number, number, number];
  winner: Side | null;
  decidedBy: "rounds" | "score" | "draw";
  summary: string;
  /** A next step for the fighter who lost, from their weakest round. */
  tip: { side: Side; round: string; title: string; detail: string } | null;
}

type Report = AnalysisResult;

interface Measure {
  share: number;
  display: string;
  evidence: string;
  /** Raw tie-break value, higher is better. */
  tie: number;
}

interface RoundDefinition {
  id: RoundId;
  title: string;
  short: string;
  /** The score category the improvement plan uses for this round, if any. */
  category: string | null;
  tieBreak: string | null;
  measure: (report: Report) => Measure;
}

const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
const listNames = (names: string[], max = 3) => (names.length > max ? `${names.slice(0, max).join(", ")} +${names.length - max}` : names.join(", "));

/** Original repos the developer mostly wrote themselves. */
export function ownOriginals(report: Pick<Report, "projects">) {
  return report.projects.filter((project) => project.classification === "original" && (project.authoredShare ?? 1) >= OWN_SHARE);
}

function category(report: Report, id: Report["scoring"]["categories"][number]["id"]) {
  const found = report.scoring.categories.find((item) => item.id === id);
  return found ?? { id, label: id, score: 0, max: 0, signals: [] };
}

/** The category's best signal and the repos behind it, as one line. */
function strongestSignal(report: Report, id: Report["scoring"]["categories"][number]["id"]): string {
  const best = [...category(report, id).signals]
    .filter((signal) => signal.points > 0)
    .sort((a, b) => b.points / (b.maxPoints || 1) - a.points / (a.maxPoints || 1) || b.points - a.points || a.label.localeCompare(b.label))[0];
  if (!best) return "Nothing scored here yet";
  const repos = [...new Set(best.evidence.map((item) => item.repo))].sort();
  return repos.length > 0 ? `Best: ${best.label} (${listNames(repos)})` : `Best: ${best.label}`;
}

function categoryMeasure(report: Report, id: Report["scoring"]["categories"][number]["id"]): Pick<Measure, "share" | "display"> {
  const { score, max } = category(report, id);
  return { share: max > 0 ? score / max : 0, display: `${score}/${max}` };
}

function strongTechnologies(report: Report): string[] {
  return report.technologies
    .filter((technology) => technology.strength === "strong" && technology.category !== "language")
    .sort((a, b) => b.repos.length - a.repos.length || a.name.localeCompare(b.name))
    .map((technology) => technology.name);
}

export const ROUNDS: RoundDefinition[] = [
  {
    id: "quality",
    title: "Code quality",
    short: "code quality",
    category: "Repository quality",
    tieBreak: null,
    measure: (report) => ({
      ...categoryMeasure(report, "repositoryQuality"),
      evidence: strongestSignal(report, "repositoryQuality"),
      tie: 0,
    }),
  },
  {
    id: "practices",
    title: "Engineering practices",
    short: "practices",
    category: "Engineering practices",
    tieBreak: "own repos with tests and CI",
    measure: (report) => {
      const repos = ownOriginals(report)
        .filter((project) => project.practices.tests && project.practices.ci)
        .map((project) => project.name)
        .sort();
      const evidence = repos.length > 0 ? `${plural(repos.length, "repo")} ship tests and CI: ${listNames(repos)}` : "No own repo ships tests and CI yet";
      return {
        ...categoryMeasure(report, "engineeringPractices"),
        evidence,
        tie: repos.length,
      };
    },
  },
  {
    id: "complexity",
    title: "Project complexity",
    short: "complexity",
    category: "Project complexity",
    tieBreak: "commits on the signature project",
    measure: (report) => {
      const signature = devCard(report).signature;
      const evidence = signature ? `Signature project: ${signature.name}, ${plural(signature.commits, "commit")}` : strongestSignal(report, "projectComplexity");
      return {
        ...categoryMeasure(report, "projectComplexity"),
        evidence,
        tie: signature?.commits ?? 0,
      };
    },
  },
  {
    id: "range",
    title: "Stack range",
    short: "range",
    category: "Skill diversity",
    tieBreak: "technologies proven in code",
    measure: (report) => {
      const strong = strongTechnologies(report);
      const evidence = strong.length > 0 ? `${plural(strong.length, "technology", "technologies")} proven in code: ${listNames(strong, 4)}` : "No technology proven in code yet";
      return {
        ...categoryMeasure(report, "skillDiversity"),
        evidence,
        tie: strong.length,
      };
    },
  },
  {
    id: "consistency",
    title: "Consistency",
    short: "consistency",
    category: "Activity",
    tieBreak: "longest streak",
    measure: (report) => {
      const stats = wrappedStats(report);
      const streak = stats.longestStreak?.length ?? 0;
      const evidence = stats.from ? `${plural(stats.activeDays, "active day")} this year, longest streak ${plural(streak, "day")}` : "No contribution calendar from GitHub";
      return {
        share: Math.min(1, stats.activeDays / WRAPPED_DAYS),
        display: `${stats.activeDays} days`,
        evidence,
        tie: streak,
      };
    },
  },
  {
    id: "achievements",
    title: "Achievements",
    short: "achievements",
    category: null,
    tieBreak: "Gold and Platinum badges",
    measure: (report) => {
      const summary = achievementSummary(achievements(report));
      const top = summary.tiers.gold + summary.tiers.platinum;
      const evidence = `${summary.level} · ${plural(summary.tiers.platinum, "Platinum", "Platinum")}, ${plural(summary.tiers.gold, "Gold", "Gold")}, ${summary.unlocked}/${summary.total} unlocked`;
      return {
        share: summary.maxPoints > 0 ? summary.points / summary.maxPoints : 0,
        display: `${summary.points} pts`,
        evidence,
        tie: top,
      };
    },
  },
];

/** Damage for the loser of a round won by `margin` (a share difference, 0–1). */
export function damageFor(margin: number): number {
  return Math.max(MIN_DAMAGE, Math.min(MAX_DAMAGE, Math.round(MIN_DAMAGE + margin * 60)));
}

function fighter(report: Report): Fighter {
  const card = devCard(report);
  return {
    username: report.profile.username,
    name: card.name,
    slug: report.profile.username.toLowerCase(),
    score: report.score,
    card,
  };
}

function settle(
  a: Measure,
  b: Measure,
): {
  winner: Side | null;
  decidedBy: Round["decidedBy"];
  damage: [number, number];
} {
  const margin = Math.abs(a.share - b.share);
  if (margin > DRAW_MARGIN) {
    const winner: Side = a.share > b.share ? 0 : 1;
    const hit = damageFor(margin);
    return {
      winner,
      decidedBy: "margin",
      damage: winner === 0 ? [0, hit] : [hit, 0],
    };
  }
  if (a.tie !== b.tie) {
    const winner: Side = a.tie > b.tie ? 0 : 1;
    return {
      winner,
      decidedBy: "tie-break",
      damage: winner === 0 ? [0, MIN_DAMAGE] : [MIN_DAMAGE, 0],
    };
  }
  return {
    winner: null,
    decidedBy: "draw",
    damage: [DRAW_DAMAGE, DRAW_DAMAGE],
  };
}

export function versus(reportA: Report, reportB: Report): VersusResult {
  const fighters: [Fighter, Fighter] = [fighter(reportA), fighter(reportB)];
  const hp: [number, number] = [START_HP, START_HP];
  const rounds: Round[] = ROUNDS.map((definition, index) => {
    const measures = [definition.measure(reportA), definition.measure(reportB)] as const;
    const { winner, decidedBy, damage } = settle(measures[0], measures[1]);
    hp[0] = Math.max(0, hp[0] - damage[0]);
    hp[1] = Math.max(0, hp[1] - damage[1]);
    return {
      id: definition.id,
      number: index + 1,
      title: definition.title,
      short: definition.short,
      sides: [
        {
          share: measures[0].share,
          display: measures[0].display,
          evidence: measures[0].evidence,
        },
        {
          share: measures[1].share,
          display: measures[1].display,
          evidence: measures[1].evidence,
        },
      ],
      winner,
      decidedBy,
      tieBreak: decidedBy === "tie-break" ? definition.tieBreak : null,
      damage,
      hp: [hp[0], hp[1]],
    };
  });

  const wins: [number, number] = [rounds.filter((round) => round.winner === 0).length, rounds.filter((round) => round.winner === 1).length];
  const tally: [number, number, number] = [wins[0], wins[1], rounds.length - wins[0] - wins[1]];
  let winner: Side | null = null;
  let decidedBy: VersusResult["decidedBy"] = "draw";
  if (wins[0] !== wins[1]) {
    winner = wins[0] > wins[1] ? 0 : 1;
    decidedBy = "rounds";
  } else if (fighters[0].score !== fighters[1].score) {
    winner = fighters[0].score > fighters[1].score ? 0 : 1;
    decidedBy = "score";
  }

  return {
    fighters,
    rounds,
    tally,
    winner,
    decidedBy,
    summary: summarize(fighters, rounds, tally, winner, decidedBy),
    tip: tipFor(winner, rounds, [reportA, reportB]),
  };
}

function summarize(fighters: [Fighter, Fighter], rounds: Round[], tally: [number, number, number], winner: Side | null, decidedBy: VersusResult["decidedBy"]): string {
  if (winner === null) return `A dead heat: ${tally[0]}–${tally[1]} on rounds and the same overall score.`;
  const name = `@${fighters[winner].username}`;
  if (decidedBy === "score") {
    return `${tally[0]}–${tally[1]} on rounds, so the overall score decides it: ${name} wins ${fighters[winner].score} to ${fighters[1 - winner].score}.`;
  }
  const best = rounds
    .filter((round) => round.winner === winner)
    .sort((a, b) => Math.abs(b.sides[0].share - b.sides[1].share) - Math.abs(a.sides[0].share - a.sides[1].share) || a.number - b.number)
    .slice(0, 2)
    .map((round) => round.short);
  const score = winner === 0 ? `${tally[0]}–${tally[1]}` : `${tally[1]}–${tally[0]}`;
  return `${name} takes it ${score}, winning on ${best.join(" and ")}.`;
}

function tipFor(winner: Side | null, rounds: Round[], reports: [Report, Report]): VersusResult["tip"] {
  if (winner === null) return null;
  const side = (1 - winner) as Side;
  const weakest = [...rounds].sort((a, b) => a.sides[side].share - b.sides[side].share || a.number - b.number)[0];
  const definition = ROUNDS.find((round) => round.id === weakest.id)!;
  const actions = improvementPlan(reports[side]);
  const action = actions.find((item) => item.category === definition.category) ?? actions[0];
  if (!action) return null;
  return {
    side,
    round: weakest.title,
    title: action.title,
    detail: action.detail,
  };
}

/** The canonical battle URL, usernames lower-cased. */
export const versusPath = (a: string, b: string) => `/versus/${encodeURIComponent(a.toLowerCase())}/${encodeURIComponent(b.toLowerCase())}`;

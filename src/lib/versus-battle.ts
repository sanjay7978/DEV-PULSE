import { cache } from "react";
import { getStoredReport } from "@/lib/analysis-cache";
import { githubUsernameSchema } from "@/lib/schemas";
import { versus } from "@/lib/versus";

const username = (raw: string) => {
  const parsed = githubUsernameSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

/** Both stored reports and the battle (never starts an analysis), or which part is wrong. Shared by the page and its OG image. */
export const loadBattle = cache(async (rawA: string, rawB: string) => {
  const a = username(rawA);
  const b = username(rawB);
  if (!a || !b || a.toLowerCase() === b.toLowerCase()) return { status: "invalid" as const };
  const [reportA, reportB] = await Promise.all([getStoredReport(a), getStoredReport(b)]);
  if (!reportA || !reportB || reportA.meta.scoringVersion !== reportB.meta.scoringVersion) return { status: "missing" as const, a, b };
  return {
    status: "ok" as const,
    a,
    b,
    reportA,
    reportB,
    result: versus(reportA, reportB),
  };
});

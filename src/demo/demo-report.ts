import { analyzeProfile } from "@/engine";
import { fixPlan } from "@/engine/fix-plan";
import { assembleResult } from "@/lib/analysis-result";
import { analysisResultSchema } from "@/lib/schemas";
import { demoInsightsSchema, demoSnapshotSchema } from "./demo-schema";
import insightsJson from "./demo-insights.json";
import snapshotJson from "./demo-profile.json";

/**
 * The landing-page sample. Only the GitHub snapshot and the AI text are
 * stored (`npm run demo:generate`); the score, signals, technologies and fix
 * plan are computed here by the current engine, so the sample can never show
 * numbers from an older scoring version. Dated at the snapshot time, so the
 * activity window matches the data.
 */
const snapshot = demoSnapshotSchema.parse(snapshotJson);
const now = new Date(snapshot.analyzedAt);
const engine = analyzeProfile(snapshot.profile, now);

export const demoProfile = snapshot.profile;

const demoReport = analysisResultSchema.parse(
  assembleResult({
    profile: snapshot.profile,
    engine,
    plan: fixPlan(snapshot.profile, now, engine),
    insights: demoInsightsSchema.parse(insightsJson),
    now,
  }),
);

export default demoReport;

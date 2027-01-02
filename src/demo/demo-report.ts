import { analysisResultSchema } from "@/lib/schemas";
import reportJson from "./demo-report.json";

/**
 * The landing-page sample, scored ahead of time from the saved GitHub
 * snapshot (score-demo.ts), so no server scores it again when it starts.
 * `demo-report.test.ts` scores the snapshot with the current engine and
 * compares, so the sample can never show numbers from an older scoring
 * version: run `npm run demo:score` after a scoring change.
 */
const demoReport = analysisResultSchema.parse(reportJson);

export default demoReport;

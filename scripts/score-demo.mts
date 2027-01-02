/** Scores the saved landing sample with the current engine into src/demo/demo-report.json. No network. Run after a scoring change. */
import { readFileSync, writeFileSync } from "node:fs";

const { scoreDemo } = await import("@/demo/score-demo");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const report = scoreDemo(read("src/demo/demo-profile.json"), read("src/demo/demo-insights.json"));
writeFileSync("src/demo/demo-report.json", `${JSON.stringify(report, null, 2)}\n`);
console.log(`Scored the sample: ${report.score} (scoring ${report.meta.scoringVersion})`);

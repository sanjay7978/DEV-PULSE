"use client";

import { useCallback, useState } from "react";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import { type AnalysisResult, type AnalysisStage, githubUsernameSchema } from "@/lib/schemas";

export type Side = { status: "idle" } | { status: "loading"; stage: AnalysisStage | null } | { status: "error"; message: string } | { status: "done"; result: AnalysisResult };

/**
 * Two analyses side by side, shared by Compare and Versus. Both run in
 * parallel; cached profiles return at once. `run` resolves to the two
 * usernames when both finished, or null; `onStart` runs once the pair is valid.
 */
export function useTwoAnalyses() {
  const [names, setNames] = useState<[string, string]>(["", ""]);
  const [sides, setSides] = useState<[Side, Side]>([{ status: "idle" }, { status: "idle" }]);
  const [validation, setValidation] = useState<string | null>(null);

  const run = useCallback(async (rawA: string, rawB: string, onStart?: (a: string, b: string) => void): Promise<[string, string] | null> => {
    const parsed = [githubUsernameSchema.safeParse(rawA), githubUsernameSchema.safeParse(rawB)];
    if (!parsed[0].success || !parsed[1].success) {
      setValidation("Enter two valid GitHub usernames.");
      return null;
    }
    const [a, b] = [parsed[0].data, parsed[1].data];
    if (a.toLowerCase() === b.toLowerCase()) {
      setValidation("Pick two different developers.");
      return null;
    }
    setValidation(null);
    onStart?.(a, b);
    setNames([a, b]);
    setSides([
      { status: "loading", stage: null },
      { status: "loading", stage: null },
    ]);

    const update = (index: 0 | 1, side: Side) => setSides((current) => (index === 0 ? [side, current[1]] : [current[0], side]));
    const done = await Promise.all(
      ([a, b] as const).map(async (username, index) => {
        const position = index as 0 | 1;
        try {
          const result = await requestAnalysis(username, (stage) => update(position, { status: "loading", stage }));
          update(position, { status: "done", result });
          return true;
        } catch (error) {
          update(position, {
            status: "error",
            message: error instanceof AnalyzeError ? error.message : "Analysis failed.",
          });
          return false;
        }
      }),
    );
    return done.every(Boolean) ? [a, b] : null;
  }, []);

  return {
    names,
    sides,
    validation,
    run,
    loading: sides.some((side) => side.status === "loading"),
  };
}

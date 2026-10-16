"use client";

import { ArrowLeftRight, CircleAlert, LoaderCircle } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import { ANALYSIS_STAGES, type AnalysisResult, type AnalysisStage, githubUsernameSchema } from "@/lib/schemas";
import { CompareView } from "./compare-view";

type Side = { status: "idle" } | { status: "loading"; stage: AnalysisStage | null } | { status: "error"; message: string } | { status: "done"; result: AnalysisResult };

const STAGE_TEXT: Record<AnalysisStage, string> = {
  fetching: "Fetching repositories",
  detecting: "Detecting technologies",
  scoring: "Scoring",
  insights: "Generating insights",
};

function SideStatus({ username, side }: { username: string; side: Side }) {
  if (side.status === "loading") {
    const step = side.stage ? ANALYSIS_STAGES.indexOf(side.stage) + 1 : 0;
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />@{username}: {side.stage ? `${STAGE_TEXT[side.stage]} (${step}/4)` : "Starting"}
      </p>
    );
  }
  if (side.status === "error") {
    return (
      <p className="flex items-center gap-2 text-sm text-danger">
        <CircleAlert aria-hidden="true" className="size-4" />@{username}: {side.message}
      </p>
    );
  }
  return null;
}

export function Comparer({ initialA = "", initialB = "" }: { initialA?: string; initialB?: string }) {
  const [inputs, setInputs] = useState<[string, string]>([initialA, initialB]);
  const [names, setNames] = useState<[string, string]>(["", ""]);
  const [sides, setSides] = useState<[Side, Side]>([{ status: "idle" }, { status: "idle" }]);
  const [validation, setValidation] = useState<string | null>(null);

  const compare = useCallback(async (rawA: string, rawB: string) => {
    const parsed = [githubUsernameSchema.safeParse(rawA), githubUsernameSchema.safeParse(rawB)];
    if (!parsed[0].success || !parsed[1].success) {
      setValidation("Enter two valid GitHub usernames.");
      return;
    }
    const [a, b] = [parsed[0].data, parsed[1].data];
    if (a.toLowerCase() === b.toLowerCase()) {
      setValidation("Pick two different developers.");
      return;
    }
    setValidation(null);
    setNames([a, b]);
    setSides([{ status: "loading", stage: null }, { status: "loading", stage: null }]);
    window.history.replaceState(null, "", `/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`);

    const update = (index: 0 | 1, side: Side) =>
      setSides((current) => (index === 0 ? [side, current[1]] : [current[0], side]));

    // Both analyses run in parallel; cached profiles return instantly.
    await Promise.all(
      ([a, b] as const).map(async (username, index) => {
        const position = index as 0 | 1;
        try {
          const result = await requestAnalysis(username, (stage) => update(position, { status: "loading", stage }));
          update(position, { status: "done", result });
        } catch (error) {
          update(position, { status: "error", message: error instanceof AnalyzeError ? error.message : "Analysis failed." });
        }
      }),
    );
  }, []);

  useEffect(() => {
    if (initialA && initialB) void compare(initialA, initialB);
  }, [compare, initialA, initialB]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void compare(inputs[0], inputs[1]);
  }

  const loading = sides.some((side) => side.status === "loading");

  return (
    <div className="space-y-8">
      <form onSubmit={onSubmit} noValidate className="flex max-w-3xl flex-col gap-2 sm:flex-row sm:items-end">
        {[0, 1].map((index) => (
          <div key={index} className="flex-1">
            <label htmlFor={`compare-${index}`} className="text-sm font-medium">
              Developer {index === 0 ? "A" : "B"}
            </label>
            <Input
              id={`compare-${index}`}
              className="mt-2 font-mono"
              placeholder="github username"
              autoCapitalize="none"
              spellCheck={false}
              value={inputs[index]}
              disabled={loading}
              onChange={(event) => {
                const value = event.target.value.replace(/^@|^https?:\/\/github\.com\//i, "");
                setInputs((current) => (index === 0 ? [value, current[1]] : [current[0], value]));
              }}
            />
          </div>
        ))}
        <Button type="submit" size="lg" disabled={loading || !inputs[0].trim() || !inputs[1].trim()} className="sm:min-w-36">
          {loading ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <ArrowLeftRight aria-hidden="true" className="size-4" />}
          Compare
        </Button>
      </form>
      {validation && <p className="-mt-6 text-sm text-danger">{validation}</p>}

      <div aria-live="polite" className="space-y-1">
        {sides.map((side, index) => (
          <SideStatus key={index} username={names[index]} side={side} />
        ))}
      </div>

      {sides[0].status === "done" && sides[1].status === "done" && <CompareView a={sides[0].result} b={sides[1].result} />}
    </div>
  );
}

"use client";

import { ArrowLeftRight, CircleAlert, LoaderCircle, Swords } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Arena } from "@/components/versus/arena";
import { buildConstellation } from "@/lib/constellation";
import { ANALYSIS_STAGES, type AnalysisStage } from "@/lib/schemas";
import { versus } from "@/lib/versus";
import { CompareView } from "./compare-view";
import { type Side, useTwoAnalyses } from "./use-two-analyses";

const STAGE_TEXT: Record<AnalysisStage, string> = {
  fetching: "Fetching repositories",
  detecting: "Detecting technologies",
  scoring: "Scoring",
  insights: "Generating insights",
};

export function SideStatus({ username, side }: { username: string; side: Side }) {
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

type Mode = "side" | "battle";

function compareUrl(a: string, b: string, mode: Mode): string {
  return `/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}${mode === "battle" ? "&mode=battle" : ""}`;
}

export function Comparer({ initialA = "", initialB = "", initialMode = "side" }: { initialA?: string; initialB?: string; initialMode?: Mode }) {
  const [inputs, setInputs] = useState<[string, string]>([initialA, initialB]);
  const [mode, setMode] = useState<Mode>(initialMode);
  const { names, sides, validation, run, loading } = useTwoAnalyses();

  const compare = (a: string, b: string) => run(a, b, (validA, validB) => window.history.replaceState(null, "", compareUrl(validA, validB, mode)));

  function changeMode(next: Mode) {
    setMode(next);
    if (names[0] && names[1]) window.history.replaceState(null, "", compareUrl(names[0], names[1], next));
    else {
      const url = new URL(window.location.href);
      if (next === "battle") url.searchParams.set("mode", "battle");
      else url.searchParams.delete("mode");
      window.history.replaceState(null, "", url);
    }
  }

  const both = sides[0].status === "done" && sides[1].status === "done" ? ([sides[0].result, sides[1].result] as const) : null;
  const battle = useMemo(() => (both ? { result: versus(both[0], both[1]), skies: [buildConstellation(both[0]), buildConstellation(both[1])] as [ReturnType<typeof buildConstellation>, ReturnType<typeof buildConstellation>] } : null), [both?.[0], both?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps -- keyed on the two results.

  useEffect(() => {
    if (initialA && initialB) void compare(initialA, initialB);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the URL's pair.
  }, [initialA, initialB]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void compare(inputs[0], inputs[1]);
  }

  return (
    <div className="space-y-8">
      <div data-testid="compare-mode" className="w-fit">
      <Segmented
        label="Compare mode"
        value={mode}
        options={[
          ["side", "Side by side"],
          ["battle", "Battle"],
        ]}
        onChange={changeMode}
      />
      </div>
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
          {loading ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : mode === "battle" ? <Swords aria-hidden="true" className="size-4" /> : <ArrowLeftRight aria-hidden="true" className="size-4" />}
          {mode === "battle" ? "Fight" : "Compare"}
        </Button>
      </form>
      {validation && <p className="-mt-6 text-sm text-danger">{validation}</p>}

      <div aria-live="polite" className="space-y-1">
        {sides.map((side, index) => (
          <SideStatus key={index} username={names[index]} side={side} />
        ))}
      </div>

      {both && mode === "side" && <CompareView a={both[0]} b={both[1]} onBattle={() => changeMode("battle")} />}
      {both && battle && mode === "battle" && <Arena key={`${names[0]}:${names[1]}`} result={battle.result} skies={battle.skies} />}
    </div>
  );
}

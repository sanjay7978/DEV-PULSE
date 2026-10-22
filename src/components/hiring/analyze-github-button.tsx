"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import type { AnalysisStage } from "@/lib/schemas";

const STAGE_TEXT: Record<AnalysisStage, string> = {
  fetching: "Fetching repositories…",
  detecting: "Detecting technologies…",
  scoring: "Scoring…",
  insights: "Writing insights…",
};

/** Analyzes a candidate's GitHub (with AI insights, as on the dashboard) and reloads the page. */
export function AnalyzeGithubButton({ username }: { username: string }) {
  const router = useRouter();
  const [stage, setStage] = useState<AnalysisStage | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      await requestAnalysis(username, setStage);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof AnalyzeError ? caught.message : "The analysis failed. Please try again.");
      setRunning(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button onClick={run} disabled={running}>
        {running ? (stage ? STAGE_TEXT[stage] : "Starting…") : `Analyze @${username}`}
      </Button>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

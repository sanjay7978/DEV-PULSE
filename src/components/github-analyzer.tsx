"use client";

import { FormEvent, useState } from "react";
import { CircleAlert } from "lucide-react";
import { requestAnalysis } from "@/lib/analyze-client";
import type { AnalysisResult } from "@/types";
import { Alert } from "@/components/ui/alert";
import { AnalysisLoading } from "@/components/analysis-loading";
import { AnalysisResults } from "@/components/analysis-results";
import { SearchForm } from "@/components/search-form";

export function GitHubAnalyzer() {
  const [username, setUsername] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedUsername = username.trim();
    if (!normalizedUsername || isLoading) return;

    setIsLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await requestAnalysis(normalizedUsername));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="contents">
      <SearchForm username={username} isLoading={isLoading} onUsernameChange={setUsername} onSubmit={analyze} />
      {error && <Alert className="mt-5 flex items-start gap-3 border-red-500/30 bg-red-500/10 text-red-100 lg:col-start-2"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><div><p className="font-semibold">Analysis failed</p><p className="mt-1 text-red-200/75">{error}</p></div></Alert>}
      {isLoading && <AnalysisLoading />}
      {result && <AnalysisResults result={result} />}
    </div>
  );
}

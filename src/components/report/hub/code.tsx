"use client";

import { Card, CardHeader } from "@/components/ui/card";
import type { AnalysisResult } from "@/types";
import { ProofButton } from "../proof/proof-context";
import { XrayButton } from "../xray/xray-context";
import { RepoLink } from "./shared";

/** Code tab: for each project, the exact lines behind its claims and its architecture. */
export function CodeTab({ result, proofs, Section }: { result: AnalysisResult; proofs: boolean; Section: "h2" | "h3" }) {
  const projects = result.projects.filter((project) => project.classification !== "fork");
  return (
    <Card className="p-6 sm:p-8" data-print-hide>
      <CardHeader>
        <Section className="text-base font-semibold tracking-tight">Code behind the claims</Section>
      </CardHeader>
      {!proofs ? (
        <p className="mt-4 text-sm text-muted-foreground">Open a full report to see the code behind each claim.</p>
      ) : projects.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No original projects to show code for.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {projects.map((project) => (
            <li key={project.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <RepoLink owner={result.profile.username} repo={project.name} />
              <span className="ml-auto flex flex-wrap gap-2">
                <ProofButton target={{ repo: project.name }} variant="button" label="Show me the code" />
                <XrayButton repo={project.name} compact />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

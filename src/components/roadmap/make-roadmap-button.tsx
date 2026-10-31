"use client";

import { LoaderCircle, Route } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiErrorSchema, type JobRequirement, type RoadmapSource } from "@/lib/schemas";

/** The first line of the job description, as a default roadmap name. */
export function roadmapTitleFrom(jobDescription: string): string {
  const line = jobDescription.split(/\r?\n/).map((item) => item.trim()).find((item) => item.length > 0) ?? "";
  const title = line.replace(/^#+\s*/, "").slice(0, 80).trim();
  return title.length >= 3 ? title : "My job roadmap";
}

/** Saves a roadmap from a job match the page already holds (requirement names only) and opens it. */
export function MakeRoadmapButton({
  username,
  jobDescription,
  source,
  requirements,
}: {
  username: string;
  jobDescription: string;
  source: RoadmapSource;
  requirements: Array<JobRequirement & { onResume: boolean }>;
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);

  async function make() {
    setState("saving");
    setError(null);
    try {
      const response = await fetch("/api/roadmaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          title: roadmapTitleFrom(jobDescription),
          source,
          requirements: requirements.slice(0, 40).map(({ name, kind, importance, onResume }) => ({ name, kind, importance, onResume })),
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const parsed = apiErrorSchema.safeParse(body);
        throw new Error(parsed.success ? parsed.data.error.message : "Couldn't make the roadmap. Please try again.");
      }
      const id = typeof body === "object" && body !== null && "id" in body && typeof body.id === "string" ? body.id : null;
      if (!id) throw new Error("The server sent an unexpected response.");
      router.push(`/roadmap/${id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't make the roadmap. Please try again.");
      setState("idle");
    }
  }

  return (
    <div data-print-hide>
      <Button type="button" size="sm" onClick={make} disabled={state === "saving"}>
        {state === "saving" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Route aria-hidden="true" className="size-4" />}
        Turn this into a roadmap
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

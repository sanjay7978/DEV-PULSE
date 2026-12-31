"use client";

import { MessageSquareCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { QuestionList } from "./question-list";
import { openViva, VivaSession } from "./viva-session";

/** The one interview tool: practise it as a session, or read the same questions as a list. */
export function VivaCard({ username, Section }: { username: string; Section: "h2" | "h3" }) {
  return (
    <Card className="p-6 sm:p-8" data-print-avoid-break aria-labelledby="viva-heading">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center" data-print-hide>
        <div className="min-w-0 flex-1">
          <Section id="viva-heading" className="text-lg font-semibold tracking-tight">
            AI Viva
          </Section>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            A practice interview about this profile&apos;s own code and projects. Speak or type your answers, get a follow-up when something is missing, and finish with a scorecard.
          </p>
        </div>
        <Button type="button" onClick={openViva} className="shrink-0 self-start sm:self-center" data-testid="viva-open">
          <MessageSquareCode aria-hidden="true" className="size-4" />
          Start the viva
        </Button>
      </div>
      <div className="mt-6 border-t border-border pt-5">
        <QuestionList username={username} Heading={Section === "h2" ? "h3" : "h4"} />
      </div>
      <VivaSession username={username} />
    </Card>
  );
}

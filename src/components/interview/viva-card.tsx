"use client";

import { MessageSquareCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MockInterview, type MockReport, openViva } from "./mock-interview";

/** The Interview tab's flagship: questions about the candidate's own code, with the lines shown. */
export function VivaCard({ username, report }: { username: string; report: MockReport }) {
  return (
    <Card className="p-6 sm:p-8" data-print-hide aria-labelledby="viva-heading">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <h3 id="viva-heading" className="text-lg font-semibold tracking-tight">
            AI Viva
          </h3>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Questions about your own code. Each one shows the lines it is about, and your answer is checked against them.
          </p>
        </div>
        <Button type="button" onClick={openViva} className="shrink-0 self-start sm:self-center" data-testid="viva-open">
          <MessageSquareCode aria-hidden="true" className="size-4" />
          Start the viva
        </Button>
      </div>
      <MockInterview kind="viva" username={username} report={report} />
    </Card>
  );
}

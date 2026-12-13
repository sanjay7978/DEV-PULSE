import { Card } from "@/components/ui/card";
import type { MockReport } from "@/components/interview/mock-interview";
import { MockInterviewCard } from "@/components/interview/mock-interview-card";
import { VivaCard } from "@/components/interview/viva-card";
import { InterviewQuestions } from "../interview-questions";
import { SignInPrompt } from "./sign-in-prompt";

/** Interview tab: an AI viva about their code, a spoken mock interview and questions about this developer's own repos (signed in). */
export function InterviewTab({
  username,
  report,
  Section,
  available,
  viewerSignedIn,
}: {
  username: string;
  report: MockReport;
  Section: "h2" | "h3";
  available: boolean;
  viewerSignedIn: boolean;
}) {
  if (!available) return <SignInPrompt tool="interview" username={username} signedIn={viewerSignedIn} />;
  return (
    <div className="space-y-6">
      <VivaCard username={username} report={report} />
      <MockInterviewCard username={username} report={report} />
      <Card className="p-6 sm:p-8" data-print-avoid-break>
        <InterviewQuestions username={username} owner={username} headingLevel={Section} />
      </Card>
    </div>
  );
}

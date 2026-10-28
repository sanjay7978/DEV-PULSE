import { Card } from "@/components/ui/card";
import { InterviewQuestions } from "../interview-questions";
import { SignInPrompt } from "./sign-in-prompt";

/** Interview tab: questions about this developer's own repos (signed in). */
export function InterviewTab({ username, Section, available, viewerSignedIn }: { username: string; Section: "h2" | "h3"; available: boolean; viewerSignedIn: boolean }) {
  if (!available) return <SignInPrompt tool="interview" signedIn={viewerSignedIn} />;
  return (
    <Card className="p-6 sm:p-8" data-print-avoid-break>
      <InterviewQuestions username={username} owner={username} headingLevel={Section} />
    </Card>
  );
}

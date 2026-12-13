import { Card } from "@/components/ui/card";
import { JobMatch } from "../job-match";
import { SignInPrompt } from "./sign-in-prompt";

/** Job fit tab: match the profile against a pasted job description (signed in). */
export function JobFitTab({ username, Section, available, viewerSignedIn }: { username: string; Section: "h2" | "h3"; available: boolean; viewerSignedIn: boolean }) {
  if (!available) return <SignInPrompt tool="job-fit" username={username} signedIn={viewerSignedIn} />;
  return (
    <Card className="p-6 sm:p-8" data-print-avoid-break>
      <JobMatch username={username} owner={username} headingLevel={Section} />
    </Card>
  );
}

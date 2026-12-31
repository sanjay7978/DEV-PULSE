import { Card } from "@/components/ui/card";
import { JobMatch } from "../job-match";
import { SignInPrompt } from "./sign-in-prompt";

/** Job fit tab: match the profile against a pasted job description (signed in, or the example on the landing sample). */
export function JobFitTab({ username, Section, available, sample = false, viewerSignedIn }: { username: string; Section: "h2" | "h3"; available: boolean; sample?: boolean; viewerSignedIn: boolean }) {
  if (!available && !sample) return <SignInPrompt tool="job-fit" username={username} signedIn={viewerSignedIn} />;
  return (
    <Card className="p-6 sm:p-8" data-print-avoid-break>
      <JobMatch username={username} owner={username} headingLevel={Section} sample={sample ? { signedIn: viewerSignedIn } : undefined} />
    </Card>
  );
}

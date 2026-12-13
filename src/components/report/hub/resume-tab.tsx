import { RecruiterLinkButton } from "@/components/brief/recruiter-links";
import { ResumeChecker } from "@/components/resume/resume-checker";
import { Card } from "@/components/ui/card";
import { SignInPrompt } from "./sign-in-prompt";

/** Resume tab: the resume check, pre-filled with this profile (signed in). */
export function ResumeTab({ username, available, viewerSignedIn }: { username: string; available: boolean; viewerSignedIn: boolean }) {
  if (!available) return <SignInPrompt tool="resume" username={username} signedIn={viewerSignedIn} />;
  return (
    <Card className="p-6 sm:p-8" data-print-hide>
      <ResumeChecker initialUsername={username} />
      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-4 text-sm text-muted-foreground">
        <span className="flex-1">Applying somewhere? Attach this check to a private one-page brief. Only the result is kept, never the resume.</span>
        <RecruiterLinkButton />
      </div>
    </Card>
  );
}

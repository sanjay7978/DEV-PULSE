import { ResumeChecker } from "@/components/resume/resume-checker";
import { Card } from "@/components/ui/card";
import { SignInPrompt } from "./sign-in-prompt";

/** Resume tab: the resume check, pre-filled with this profile (signed in). */
export function ResumeTab({ username, available, viewerSignedIn }: { username: string; available: boolean; viewerSignedIn: boolean }) {
  if (!available) return <SignInPrompt tool="resume" signedIn={viewerSignedIn} />;
  return (
    <Card className="p-6 sm:p-8" data-print-hide>
      <ResumeChecker initialUsername={username} />
    </Card>
  );
}

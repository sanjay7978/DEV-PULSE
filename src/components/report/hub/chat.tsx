import { Card } from "@/components/ui/card";
import { ProfileChat } from "../profile-chat";
import { SignInPrompt } from "./sign-in-prompt";

/** Chat tab: questions about the profile, answered with citations (signed in). */
export function ChatTab({ username, Section, available, viewerSignedIn }: { username: string; Section: "h2" | "h3"; available: boolean; viewerSignedIn: boolean }) {
  if (!available) return <SignInPrompt tool="chat" username={username} signedIn={viewerSignedIn} />;
  return (
    <Card className="p-6 sm:p-8" data-print-hide>
      <ProfileChat username={username} owner={username} headingLevel={Section} />
    </Card>
  );
}

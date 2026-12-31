import { VivaCard } from "@/components/interview/viva-card";
import { SignInPrompt } from "./sign-in-prompt";

/** Interview tab: AI Viva, one practice interview about this developer's own code and projects (signed in). */
export function InterviewTab({ username, Section, available, viewerSignedIn }: { username: string; Section: "h2" | "h3"; available: boolean; viewerSignedIn: boolean }) {
  if (!available) return <SignInPrompt tool="interview" username={username} signedIn={viewerSignedIn} />;
  return <VivaCard username={username} Section={Section} />;
}

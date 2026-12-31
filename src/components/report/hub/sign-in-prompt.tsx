import { ArrowRight, Lock } from "lucide-react";
import { authLoginHref } from "@/lib/auth-return";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const COPY: Record<"job-fit" | "resume" | "interview" | "roadmap" | "chat", { title: string; body: string }> = {
  "job-fit": { title: "Match this profile against a job", body: "Paste a job description and see every requirement as proven in code, mentioned only, or missing, with links to the repos." },
  resume: { title: "Check a resume against this code", body: "Upload a resume and see which claims the public code backs up, then get stronger resume lines built from verified facts." },
  interview: { title: "An interview on this code", body: "Practise answering questions about real excerpts and projects, out loud or typed, or copy the questions for your own interview." },
  roadmap: { title: "Plan the skills still missing", body: "Turn a job description into a roadmap that ticks off milestones when the code shows them." },
  chat: { title: "Ask anything about this profile", body: "Ask in plain English and get answers that cite the repos and READMEs they came from." },
};

/**
 * Shown in a tab whose tool isn't available here: to visitors, a way to sign
 * in; to signed-in viewers of the static demo, a way to the dashboard.
 */
export function SignInPrompt({ tool, username, signedIn = false }: { tool: keyof typeof COPY; username: string; signedIn?: boolean }) {
  const { title, body } = COPY[tool];
  return (
    <Card className="flex flex-col items-center gap-4 p-10 text-center" data-testid="sign-in-prompt" data-print-hide>
      <span className="grid size-11 place-items-center rounded-full bg-primary-soft text-primary">
        <Lock aria-hidden="true" className="size-5" />
      </span>
      <div>
        <p className="font-display text-3xl">{title}</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{body}</p>
      </div>
      <Button asChild>
        {signedIn ? (
          <a href="/dashboard">
            Try it on any profile <ArrowRight aria-hidden="true" className="size-4" />
          </a>
        ) : (
          <a href={authLoginHref(`/report/${encodeURIComponent(username)}#${tool}`)}>
            Sign in with Google to use it <ArrowRight aria-hidden="true" className="size-4" />
          </a>
        )}
      </Button>
    </Card>
  );
}

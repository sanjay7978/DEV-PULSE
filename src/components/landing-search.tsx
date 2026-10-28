"use client";

import { ArrowRight, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { githubUsernameSchema } from "@/lib/schemas";

/**
 * The landing page's "try it" box. Signed in, it analyzes on the dashboard;
 * signed out, it opens the public report (which offers sign-in when nobody
 * has analyzed that profile yet).
 */
export function LandingSearch({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = githubUsernameSchema.safeParse(value.trim().replace(/^@/, "").replace(/^https?:\/\/github\.com\//i, "").replace(/\/.*$/, ""));
    if (!parsed.success) {
      setError("Enter a GitHub username, like torvalds");
      return;
    }
    router.push(signedIn ? `/dashboard?u=${encodeURIComponent(parsed.data)}` : `/report/${encodeURIComponent(parsed.data.toLowerCase())}`);
  }

  return (
    <form onSubmit={submit} className="w-full max-w-xl" role="search" aria-label="Analyze a GitHub profile">
      <div className="flex items-center gap-2 rounded-xl border border-border-strong bg-card p-1.5 pl-4 shadow-lg shadow-primary/5 transition-colors focus-within:border-primary">
        <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="font-mono text-sm text-subtle-foreground" aria-hidden="true">
          github.com/
        </span>
        <input
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          aria-label="GitHub username"
          placeholder="username"
          className="h-10 min-w-0 flex-1 bg-transparent font-mono text-sm outline-none placeholder:text-subtle-foreground"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
          {signedIn ? "Analyze" : "Open report"} <ArrowRight aria-hidden="true" className="size-4" />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

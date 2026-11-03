"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { githubUsernameSchema } from "@/lib/schemas";
import { prefersReducedMotion } from "@/lib/use-in-view";

const EXAMPLES = ["torvalds", "gaearon", "sindresorhus", "yyx990803", "sanjay7978"];

/** Types example usernames into the empty prompt, one character at a time. */
function useTypedPlaceholder(active: boolean): string {
  const [text, setText] = useState("username");
  useEffect(() => {
    if (!active || prefersReducedMotion()) return;
    let example = 0;
    let length = 0;
    let deleting = false;
    let timer = 0;
    const tick = () => {
      const word = EXAMPLES[example];
      length += deleting ? -1 : 1;
      setText(word.slice(0, Math.max(0, length)));
      let delay = deleting ? 45 : 95;
      if (!deleting && length >= word.length) {
        deleting = true;
        delay = 1600;
      } else if (deleting && length <= 0) {
        deleting = false;
        example = (example + 1) % EXAMPLES.length;
        delay = 350;
      }
      timer = window.setTimeout(tick, delay);
    };
    timer = window.setTimeout(tick, 900);
    return () => window.clearTimeout(timer);
  }, [active]);
  return text;
}

/**
 * The landing page's "try it" box, as a terminal prompt. Signed in, it
 * analyzes on the dashboard; signed out, it opens the public report (which
 * offers sign-in when nobody has analyzed that profile yet).
 */
export function LandingSearch({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const placeholder = useTypedPlaceholder(value === "" && !focused);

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
      {/* A GitHub-style input group: a fixed prefix, the username, and the action. */}
      <div className="flex h-11 items-stretch overflow-hidden rounded-md border border-input bg-card shadow-sm transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30">
        <span aria-hidden="true" className="hidden items-center border-r border-border bg-muted px-3 font-mono text-sm text-muted-foreground sm:flex">
          github.com/
        </span>
        <input
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-label="GitHub username"
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent px-3 font-mono text-sm outline-none placeholder:text-subtle-foreground"
          style={{ outline: "none" }}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="inline-flex shrink-0 items-center gap-1.5 border-l border-border bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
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

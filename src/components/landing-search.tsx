"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { startNavigation } from "@/components/shell/navigation-progress";
import { EXAMPLE_PROFILES } from "@/lib/example-profiles";
import { githubUsernameSchema } from "@/lib/schemas";
import { prefersReducedMotion } from "@/lib/use-in-view";

/** The username input's id, for links that lead to it. */
const TRY_ID = "try-username";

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
      const word = EXAMPLE_PROFILES[example];
      length += deleting ? -1 : 1;
      setText(word.slice(0, Math.max(0, length)));
      let delay = deleting ? 45 : 95;
      if (!deleting && length >= word.length) {
        deleting = true;
        delay = 1600;
      } else if (deleting && length <= 0) {
        deleting = false;
        example = (example + 1) % EXAMPLE_PROFILES.length;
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
 * analyzes on the dashboard; signed out, it opens the public report, which
 * starts the visitor's free analysis (`?run=1`) when there's no report yet.
 */
export function LandingSearch({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pending until the next page has rendered (its loading skeleton shows meanwhile).
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  // "Make yours" on a Year in code page links here: ready to type.
  useEffect(() => {
    if (window.location.hash === `#${TRY_ID}`) input.current?.focus();
  }, []);
  const placeholder = useTypedPlaceholder(value === "" && !focused);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = githubUsernameSchema.safeParse(value.trim().replace(/^@/, "").replace(/^https?:\/\/github\.com\//i, "").replace(/\/.*$/, ""));
    if (!parsed.success) {
      setError("Enter a GitHub username, like gaearon");
      return;
    }
    const href = signedIn ? `/dashboard?u=${encodeURIComponent(parsed.data)}` : `/report/${encodeURIComponent(parsed.data.toLowerCase())}?run=1`;
    startNavigation();
    startTransition(() => router.push(href));
  }

  return (
    <form onSubmit={submit} className="w-full max-w-xl" role="search" aria-label="Analyze a GitHub profile">
      <div className="overflow-hidden rounded-xl border border-border bg-[var(--night)] text-[var(--night-foreground)] shadow-[0_24px_60px_-28px_rgb(0_0_0/0.8),0_0_0_1px_rgb(255_255_255/0.03)] transition-[border-color,box-shadow] focus-within:border-primary focus-within:shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_18%,transparent),0_24px_60px_-28px_rgb(0_0_0/0.8)]">
        <div aria-hidden="true" className="flex items-center gap-1.5 border-b border-[var(--night-border)] px-3 py-2">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-2 font-mono text-[11px] text-[var(--night-muted)]">~/devpulse — zsh</span>
        </div>
        <div className="flex items-center gap-2 p-1.5 pl-3">
          <span aria-hidden="true" className="shrink-0 font-mono text-sm">
            <span className="text-[var(--star-1)]">$</span> <span className="hidden text-[var(--night-muted)] sm:inline">devpulse analyze</span>
          </span>
          <span className="relative flex min-w-0 flex-1 items-center">
            <input
              ref={input}
              id={TRY_ID}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              aria-label="GitHub username"
              placeholder={placeholder}
              className="peer scroll-mt-40 h-10 w-full min-w-0 bg-transparent font-mono text-sm text-[var(--star-2)] caret-[var(--star-1)] outline-none placeholder:text-[var(--night-muted)]"
              style={{ outline: "none" }}
              autoComplete="off"
              spellCheck={false}
            />
          </span>
          <button
            type="submit"
            disabled={pending}
            aria-busy={pending || undefined}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.98] disabled:opacity-80"
          >
            {signedIn ? "Analyze" : "Analyze free"}
            {pending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <ArrowRight aria-hidden="true" className="size-4" />}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 font-mono text-sm text-danger">
          ✗ {error}
        </p>
      )}
    </form>
  );
}

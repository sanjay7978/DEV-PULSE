"use client";

import { Mic } from "lucide-react";
import { MockInterview, type MockReport, openMockInterview } from "./mock-interview";

/** The Interview tab's way in: a short pitch, a start button, and the session itself. */
export function MockInterviewCard({ username, report }: { username: string; report: MockReport }) {
  return (
    <section className="relative overflow-hidden rounded-xl bg-night p-6 text-night-foreground sm:p-8" data-print-hide aria-labelledby="mock-heading">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, var(--star-2), transparent 60%)" }}
      />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-night-muted">Mock interview</p>
          <h3 id="mock-heading" className="mt-2 font-display text-3xl leading-tight">
            Practice <span className="italic text-[color:var(--star-2)]">out loud</span>
          </h3>
          <p className="mt-2 max-w-lg text-sm text-night-muted">
            An interviewer asks about your own repositories, listens to your answer, asks one follow-up when something&apos;s missing, and scores clarity, depth and evidence.
          </p>
        </div>
        <button
          type="button"
          onClick={openMockInterview}
          className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-night-foreground px-5 py-2.5 text-sm font-semibold text-night transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)] sm:self-center"
          data-testid="mock-open"
        >
          <Mic aria-hidden="true" className="size-4" />
          Start a mock interview
        </button>
      </div>
      <MockInterview username={username} report={report} />
    </section>
  );
}

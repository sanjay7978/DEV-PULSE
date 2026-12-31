"use client";

import { FileText, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { RESUME_TEXT_MIN } from "@/lib/resume-text";
import { cn } from "@/lib/utils";

const MAX_BYTES = 2 * 1024 * 1024;

/** A resume as a PDF upload or pasted text, with the size and type checks every resume form shares. */
export function useResumeInput(initialText = "") {
  const [mode, setMode] = useState<"upload" | "paste">(initialText ? "paste" : "upload");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState<string | null>(null);

  function pickFile(next: File | null) {
    setError(null);
    if (next && next.size > MAX_BYTES) {
      setError("Resumes are limited to 2 MB.");
      return;
    }
    if (next && next.type && next.type !== "application/pdf") {
      setError("Upload a PDF, or paste the resume text instead.");
      return;
    }
    setFile(next);
  }

  /** Something was given at all (even too little), so a form can tell "no resume" from "not enough resume". */
  const touched = mode === "upload" ? file !== null : text.trim().length > 0;
  const ready = mode === "upload" ? file !== null : text.trim().length >= RESUME_TEXT_MIN;

  /** Adds the resume to a form as `file` or `text`. */
  function appendTo(form: FormData) {
    if (mode === "upload" && file) form.set("file", file);
    else form.set("text", text);
  }

  return { mode, setMode, file, pickFile, text, setText, error, setError, touched, ready, appendTo };
}

export type ResumeInputState = ReturnType<typeof useResumeInput>;

/** The upload / paste switch, drop zone and text box. `idPrefix` keeps ids unique when two forms share a page; `pasteOnly` drops the PDF option. */
export function ResumeInput({ state, disabled, idPrefix = "resume", rows = 12, pasteOnly = false }: { state: ResumeInputState; disabled: boolean; idPrefix?: string; rows?: number; pasteOnly?: boolean }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const { mode, setMode, file, pickFile, text, setText } = state;
  return (
    <div className="space-y-4">
      {!pasteOnly && <div role="tablist" aria-label="Resume input" className="inline-flex rounded-lg border border-border bg-muted p-1">
        {(["upload", "paste"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={mode === option}
            onClick={() => setMode(option)}
            disabled={disabled}
            className={cn("rounded-md px-3 py-1.5 text-sm transition-colors", mode === option ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {option === "upload" ? "Upload PDF" : "Paste text"}
          </button>
        ))}
      </div>}

      {mode === "upload" ? (
        <div>
          <label htmlFor={`${idPrefix}-file`} className="sr-only">
            Resume PDF
          </label>
          <div
            className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border-strong bg-card px-6 py-10 text-center"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              pickFile(event.dataTransfer.files[0] ?? null);
            }}
          >
            {file ? <FileText aria-hidden="true" className="size-8 text-primary" /> : <Upload aria-hidden="true" className="size-8 text-muted-foreground" />}
            <p className="text-sm">{file ? <span className="font-medium">{file.name}</span> : "Drop a resume PDF here, or"}</p>
            <input
              ref={fileInput}
              id={`${idPrefix}-file`}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
              disabled={disabled}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={disabled}>
              {file ? "Choose another file" : "Choose a PDF"}
            </Button>
            <p className="text-xs text-subtle-foreground">PDF, up to 2 MB and 6 pages. Scanned images can&apos;t be read; paste the text instead.</p>
          </div>
        </div>
      ) : (
        <div>
          <label htmlFor={`${idPrefix}-text`} className="text-sm font-medium">
            Resume text
          </label>
          <textarea
            id={`${idPrefix}-text`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={rows}
            disabled={disabled}
            placeholder="Paste the whole resume: skills, projects, experience…"
            className="mt-2 w-full rounded-md border border-input bg-card p-4 text-sm outline-none placeholder:text-subtle-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          />
        </div>
      )}
    </div>
  );
}

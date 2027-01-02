"use client";

import { Check, Copy, ExternalLink, FileCode2, FolderOpen } from "lucide-react";
import { Fragment, useState } from "react";
import { languageForPath, type TokenKind, tokenizeLine } from "@/lib/code-tokens";
import type { ProofSnippetDto } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: "",
  comment: "italic text-subtle-foreground",
  // Plain --warning falls just short of AA on a highlighted row in the light theme.
  string: "text-[color-mix(in_oklab,var(--warning)_85%,var(--foreground))]",
  key: "text-primary",
  number: "text-danger",
  keyword: "font-semibold",
  punct: "text-muted-foreground",
};

/** One proof snippet: the file, its line numbers, and the proving lines highlighted. */
/**
 * `bodyRef`/`bodyClassName` let a caller cap the height and scroll to a line (the viva does).
 * `scrollLabel` makes the code a named, focusable area, so a keyboard can scroll long lines.
 */
export function CodeView({ snippet, bodyRef, bodyClassName, scrollLabel }: { snippet: ProofSnippetDto; bodyRef?: React.Ref<HTMLDivElement>; bodyClassName?: string; scrollLabel?: string }) {
  const [copied, setCopied] = useState(false);
  const language = languageForPath(snippet.path);
  const Icon = snippet.kind === "listing" ? FolderOpen : FileCode2;

  return (
    <figure className="overflow-hidden rounded-xl border border-border bg-background" data-testid="proof-snippet">
      <figcaption className="flex items-center gap-2 border-b border-border bg-muted/60 px-3 py-1.5 text-xs max-md:py-0">
        <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate font-mono" title={snippet.path}>
          {snippet.path}
        </span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(snippet.path).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
          aria-label={`Copy the path ${snippet.path}`}
          className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:text-foreground max-md:size-11"
        >
          {copied ? <Check aria-hidden="true" className="size-3.5 text-primary" /> : <Copy aria-hidden="true" className="size-3.5" />}
        </button>
        <a href={snippet.url} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center gap-1 rounded px-1.5 font-medium max-md:min-h-11 text-primary hover:bg-primary-soft">
          GitHub <ExternalLink aria-hidden="true" className="size-3" />
          <span className="sr-only">(opens these lines on GitHub)</span>
        </a>
      </figcaption>

      <div ref={bodyRef} className={cn("overflow-x-auto", bodyClassName)} {...(scrollLabel ? { role: "group", "aria-label": scrollLabel, tabIndex: 0 } : {})}>
        <table className="w-full border-collapse font-mono text-[12.5px] leading-6">
          <tbody>
            {snippet.lines.map((line, index) => {
              const gap = index > 0 && snippet.kind === "file" && line.n > snippet.lines[index - 1].n + 1;
              return (
                <Fragment key={`${line.n}-${index}`}>
                  {gap && (
                    <tr aria-hidden="true">
                      <td className="select-none border-r border-border px-3 text-right text-subtle-foreground">⋯</td>
                      <td />
                    </tr>
                  )}
                  <tr className={cn(line.hit && "bg-primary-soft")} data-hit={line.hit || undefined}>
                    <td className={cn("w-px select-none whitespace-nowrap border-r px-3 text-right tabular-nums", line.hit ? "border-primary text-primary" : "border-border text-subtle-foreground")}>
                      {snippet.kind === "file" ? line.n : line.hit ? "▸" : ""}
                    </td>
                    <td className="whitespace-pre px-3">
                      {snippet.kind === "listing" ? (
                        <span className={cn(line.hit && "font-semibold text-primary")}>{line.text}</span>
                      ) : (
                        <span className="code-line" style={{ "--line": index } as React.CSSProperties}>
                          {tokenizeLine(line.text, language).map((token, tokenIndex) => (
                            <span key={tokenIndex} className={TOKEN_CLASSES[token.kind]}>
                              {token.text}
                            </span>
                          ))}
                        </span>
                      )}
                      {line.hit && <span className="sr-only"> (proof)</span>}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

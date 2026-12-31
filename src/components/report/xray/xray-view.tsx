"use client";

import { Download, ExternalLink, GitCommitHorizontal, LoaderCircle, ScanLine, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { apiErrorSchema, type XrayDescriptions, type XrayResponse, xrayDescribeResponseSchema, xrayResponseSchema } from "@/lib/schemas";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { LAYER_LABELS, type XrayLayer, xrayUrl } from "@/lib/xray";
import { xrayProjects } from "@/lib/own-projects";
import { ProofButton, useProofReport } from "../proof/proof-context";
import { OPEN_XRAY_EVENT } from "./xray-context";
import { LAYER_COLORS, XrayDiagram } from "./xray-diagram";

const SCAN_MS = 2_600;
const HASH = /^#xray=(.+)$/;

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: XrayResponse };

async function readError(response: Response, fallback: string): Promise<string> {
  const data: unknown = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(data);
  return parsed.success ? parsed.data.error.message : fallback;
}

/** Inline the page's colours and fonts, so a downloaded SVG looks the same outside the page. */
function standaloneSvg(svg: SVGSVGElement, width: number, height: number): string {
  const styles = getComputedStyle(document.documentElement);
  const copy = svg.cloneNode(true) as SVGSVGElement;
  // XMLSerializer emits the SVG namespace from the element itself.
  copy.removeAttribute("xmlns");
  copy.setAttribute("width", String(width * 2));
  copy.setAttribute("height", String(height * 2));
  for (const node of [copy, ...copy.querySelectorAll("*")]) {
    for (const attribute of node.attributes) {
      attribute.value = attribute.value.replace(/var\((--[\w-]+)\)/g, (match, name: string) => styles.getPropertyValue(name).trim() || match);
    }
  }
  return new XMLSerializer().serializeToString(copy);
}

/**
 * Repo X-ray: the architecture of one repo as a diagram, from its files at a
 * commit. Opened by `XrayButton` (or a #xray= link). Boxes open a panel with
 * every path, linked to GitHub at that commit.
 */
export function XrayView({ username, signedIn, syncHash }: { username: string; signedIn: boolean; syncHash: boolean }) {
  const report = useProofReport();
  const projects = useMemo(() => (report ? xrayProjects(report) : []), [report]);
  const dialog = useRef<HTMLDialogElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const previousHash = useRef<string | null>(null);
  const [repo, setRepo] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const [state, applyState] = useState<State>({ status: "loading" });
  const [progress, setProgress] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [selected, setSelected] = useState<XrayLayer | null>(null);
  const [descriptions, setDescriptions] = useState<XrayDescriptions | null>(null);
  const [exportState, setExportState] = useState<"idle" | "saving" | "error">("idle");
  const [describing, setDescribing] = useState<"idle" | "loading" | "unavailable">("idle");

  const load = useCallback(
    async (name: string) => {
      latest.current = name;
      const setState = (next: State) => {
        // A slower answer for a project they've since left is dropped.
        if (latest.current === name) applyState(next);
      };
      setState({ status: "loading" });
      setDescriptions(null);
      setDescribing("idle");
      try {
        const response = await fetch(`/api/xray/${encodeURIComponent(username)}?repo=${encodeURIComponent(name)}`);
        if (!response.ok) {
          setState({ status: "error", message: await readError(response, "Couldn't X-ray this repository.") });
          return;
        }
        const parsed = xrayResponseSchema.safeParse(await response.json());
        if (!parsed.success) {
          setState({ status: "error", message: "Couldn't read this X-ray." });
          return;
        }
        if (latest.current !== name) return;
        setState({ status: "ready", data: parsed.data });
        setDescriptions(parsed.data.descriptions);
        setProgress(prefersReducedMotion() ? 1 : 0);
      } catch {
        setState({ status: "error", message: "GitHub couldn't be reached. Please try again." });
      }
    },
    [username],
  );

  const show = useCallback(
    (name: string) => {
      setRepo(name);
      setSelected(null);
      setExportState("idle");
      setReduced(prefersReducedMotion());
      if (!dialog.current?.open) dialog.current?.showModal();
      if (syncHash) {
        if (previousHash.current === null) previousHash.current = window.location.hash;
        window.history.replaceState(null, "", `#xray=${encodeURIComponent(name)}`);
      }
      void load(name);
    },
    [load, syncHash],
  );

  useEffect(() => {
    const onOpen = (event: Event) => {
      const name = (event as CustomEvent<string | null>).detail ?? projects[0];
      if (name) show(name);
      else toast("This profile has no projects to X-ray");
    };
    window.addEventListener(OPEN_XRAY_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_XRAY_EVENT, onOpen);
  }, [show, projects]);

  // A shared #xray= link opens straight to it.
  useEffect(() => {
    if (!syncHash) return;
    const match = window.location.hash.match(HASH);
    if (match) {
      previousHash.current = "";
      show(decodeURIComponent(match[1]));
    }
  }, [show, syncHash]);

  // The scan: progress runs 0 → 1 once the diagram arrives.
  const ready = state.status === "ready";
  useEffect(() => {
    if (!ready || reduced) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const value = Math.min(1, (now - start) / SCAN_MS);
      setProgress(value);
      if (value < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ready, reduced, repo]);

  function onClose() {
    setRepo(null);
    if (syncHash && previousHash.current !== null) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${previousHash.current}`);
      previousHash.current = null;
    }
  }

  async function describe() {
    if (!repo) return;
    setDescribing("loading");
    try {
      const response = await fetch(`/api/xray/${encodeURIComponent(username)}/describe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo }) });
      if (!response.ok) {
        toast(await readError(response, "AI descriptions aren't available right now."));
        setDescribing("unavailable");
        return;
      }
      const parsed = xrayDescribeResponseSchema.safeParse(await response.json());
      if (parsed.success && parsed.data.descriptions) {
        setDescriptions(parsed.data.descriptions);
        setDescribing("idle");
      } else setDescribing("unavailable");
    } catch {
      setDescribing("unavailable");
    }
  }

  async function download() {
    if (!svg.current || state.status !== "ready") return;
    setExportState("saving");
    try {
      const { width, height } = state.data.xray;
      const markup = standaloneSvg(svg.current, width, height);
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width * 2;
      canvas.height = height * 2;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const link = document.createElement("a");
      link.download = `${state.data.repo}-xray.png`;
      link.href = canvas.toDataURL("image/png");
      if (link.href === "data:,") throw new Error("Canvas export failed");
      link.click();
      setExportState("idle");
    } catch {
      setExportState("error");
    }
  }

  const data = state.status === "ready" ? state.data : null;
  const box = data && selected ? data.xray.boxes.find((item) => item.id === selected) ?? null : null;
  const tooSmall = data !== null && data.xray.boxes.length < 2;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="xray-title"
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-night p-0 text-night-foreground backdrop:bg-night/80 dialog-in"
      data-testid="xray-view"
    >
      {repo && (
        <div className="flex h-full flex-col">
          <header className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-night-border px-4 py-3 sm:px-6">
            <div className="min-w-[14rem] flex-1">
              <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-[color:var(--star-2)]">
                <ScanLine aria-hidden="true" className="size-3.5" /> Repo X-ray
              </p>
              <h2 id="xray-title" className="mt-1 font-display text-3xl leading-tight [overflow-wrap:anywhere]">
                {repo}
              </h2>
              {data && (
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-night-muted">
                  <a href={`${data.repoUrl}/tree/${data.xray.commit}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-night-foreground" title="The commit this was drawn from">
                    <GitCommitHorizontal aria-hidden="true" className="size-3.5" />
                    {data.xray.commit.slice(0, 7)}
                  </a>
                  <span data-testid="xray-files">Drawn from {data.xray.files.toLocaleString("en-US")} files</span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2" data-print-hide>
              {projects.length > 1 && (
                <select
                  aria-label="Project to X-ray"
                  value={repo}
                  onChange={(event) => show(event.target.value)}
                  className="h-8 max-w-52 rounded-full border border-night-border bg-night px-3 text-xs font-medium text-night-foreground hover:border-night-foreground"
                  data-testid="xray-project"
                >
                  {(projects.includes(repo) ? projects : [repo, ...projects]).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              {data && !tooSmall && (
                <>
                  {signedIn ? (
                    <button
                      type="button"
                      onClick={describe}
                      disabled={describing === "loading" || descriptions !== null}
                      className="inline-flex items-center gap-1.5 rounded-full border border-night-border px-3 py-1.5 text-xs font-medium hover:border-night-foreground disabled:opacity-50"
                    >
                      {describing === "loading" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Sparkles aria-hidden="true" className="size-3.5" />}
                      {descriptions ? "Boxes explained" : "Explain the boxes"}
                    </button>
                  ) : (
                    <a href="/api/auth/login" className="text-xs text-night-muted underline-offset-4 hover:text-night-foreground hover:underline">
                      Sign in to explain the boxes
                    </a>
                  )}
                  <button type="button" onClick={download} disabled={exportState === "saving"} className="inline-flex items-center gap-1.5 rounded-full border border-night-border px-3 py-1.5 text-xs font-medium hover:border-night-foreground">
                    <Download aria-hidden="true" className="size-3.5" /> {exportState === "saving" ? "Saving PNG…" : exportState === "error" ? "Retry PNG" : "PNG"}
                  </button>
                </>
              )}
              <button type="button" onClick={() => dialog.current?.close()} className="grid size-9 place-items-center rounded-full hover:bg-night-foreground/10" aria-label="Close the X-ray">
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
            {exportState === "error" && <p className="mt-2 w-full text-sm text-night-muted" role="alert">Couldn&apos;t save this diagram. Try the PNG export again.</p>}
          </header>

          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
              {state.status === "loading" && (
                <div className="grid h-full min-h-64 place-items-center text-sm text-night-muted" role="status">
                  <span className="inline-flex items-center gap-2">
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Reading the file tree…
                  </span>
                </div>
              )}
              {state.status === "error" && (
                <p role="alert" className="mx-auto mt-16 max-w-md text-center text-sm">
                  {state.message}
                </p>
              )}
              {data && tooSmall && (
                <p className="mx-auto mt-16 max-w-md text-center text-sm text-night-muted" data-testid="xray-too-small">
                  This repository is too small to draw: there&apos;s only {data.xray.boxes.length === 0 ? "no code" : "one kind of code"} in it.
                </p>
              )}
              {data && !tooSmall && (
                <div className="mx-auto max-w-5xl">
                  <div className="overflow-x-auto rounded-2xl border border-night-border">
                    <XrayDiagram xray={data.xray} progress={progress} pulses={!reduced} selected={selected} onSelect={(layer) => setSelected((current) => (current === layer ? null : layer))} />
                  </div>
                  <div hidden>
                    <XrayDiagram ref={svg} xray={data.xray} progress={1} pulses={false} selected={null} onSelect={() => undefined} idPrefix="xray-export" />
                  </div>
                  <p className="mt-3 text-xs text-night-muted">
                    A box appears only when files of that kind exist, by their paths and the repo&apos;s dependencies. Click a box to see its files.
                    {descriptions && <> One-line descriptions by {descriptions.source === "gemini" ? "Google Gemini" : "OpenRouter"}, checked against each box&apos;s files.</>}
                  </p>
                  {describing === "unavailable" && <p className="mt-2 text-xs text-[color:var(--star-4)]">AI descriptions aren&apos;t available right now. The diagram is complete without them.</p>}
                </div>
              )}
            </div>

            {data && box && (
              <aside className="max-h-[45dvh] overflow-y-auto border-t border-night-border p-5 lg:max-h-none lg:w-96 lg:border-l lg:border-t-0" aria-label={`${box.label} files`} data-testid="xray-panel">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: LAYER_COLORS[box.id] }} />
                  <h3 className="font-medium">{LAYER_LABELS[box.id]}</h3>
                  <span className="ml-auto font-mono text-xs text-night-muted">
                    {box.files} {box.files === 1 ? "file" : "files"}
                  </span>
                </div>
                {descriptions?.lines[box.id] && (
                  <p className="mt-3 text-sm leading-relaxed" data-testid="xray-line">
                    {descriptions.lines[box.id]}
                  </p>
                )}
                {(box.technologies.length > 0 || box.id === "tests" || box.id === "ci") && (
                  <ul className="mt-4 flex flex-wrap gap-1.5">
                    {box.technologies.map((name) => (
                      <li key={name} className="inline-flex items-center gap-1 rounded-full border border-night-border py-0.5 pl-2.5 pr-1 text-xs">
                        {name}
                        <ProofButton target={{ repo: data.repo, claim: { kind: "tech", name } }} className="text-night-muted hover:bg-night-foreground/10 hover:text-night-foreground" />
                      </li>
                    ))}
                    {box.id === "tests" && (
                      <li>
                        <ProofButton target={{ repo: data.repo, claim: { kind: "tests" } }} variant="button" label="Show the tests" className="border-night-border text-night-foreground" />
                      </li>
                    )}
                    {box.id === "ci" && (
                      <li>
                        <ProofButton target={{ repo: data.repo, claim: { kind: "ci" } }} variant="button" label="Show the CI steps" className="border-night-border text-night-foreground" />
                      </li>
                    )}
                  </ul>
                )}
                <ul className="mt-5 space-y-1 font-mono text-xs">
                  {box.paths.map((path) => (
                    <li key={path}>
                      <a
                        href={xrayUrl(data.repoUrl, data.xray.commit, path)}
                        target="_blank"
                        rel="noreferrer"
                        className="group flex items-center gap-1.5 rounded px-1.5 py-1 text-night-muted hover:bg-night-foreground/5 hover:text-night-foreground"
                      >
                        <span className="min-w-0 flex-1 truncate" title={path}>
                          {path}
                        </span>
                        <ExternalLink aria-hidden="true" className="size-3 opacity-0 group-hover:opacity-100" />
                      </a>
                    </li>
                  ))}
                </ul>
                {box.files > box.paths.length && <p className="mt-2 text-xs text-night-muted">and {box.files - box.paths.length} more</p>}
                <button type="button" onClick={() => setSelected(null)} className={cn("mt-5 text-xs text-night-muted underline-offset-4 hover:text-night-foreground hover:underline lg:hidden")}>
                  Close panel
                </button>
              </aside>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}

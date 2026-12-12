const destinationLabels: Record<string, string> = {
  dashboard: "your dashboard",
  compare: "Compare",
  "resume-check": "Resume Check",
  roadmap: "your roadmaps",
  shortlist: "Shortlist",
  report: "the report tools",
};

export function authReturnPath(raw: string | null | undefined): string | undefined {
  if (!raw || raw.length > 512 || /[\\\u0000-\u0020\u007f]/.test(raw)) return;
  const path = raw.split(/[?#]/, 1)[0];
  if (!/^\/(?:dashboard|compare|resume-check|shortlist|roadmap(?:\/[a-z\d-]+)?|report\/[a-z\d-]+)$/i.test(path)) return;
  return raw;
}

export function authDestinationLabel(path: string): string | undefined {
  return destinationLabels[path.split(/[/?#]/)[1]];
}

export function authLoginHref(path: string): string {
  const next = authReturnPath(path);
  return next ? `/api/auth/login?${new URLSearchParams({ next })}` : "/api/auth/login";
}

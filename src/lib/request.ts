import { isIP } from "node:net";

/**
 * Rejects cross-site state-changing requests. Browsers always send Origin on
 * POST; it must match the host the request was addressed to. SameSite=Lax
 * cookies already block most CSRF, this is defense in depth.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return host !== null && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Expands an IPv6 address and keeps its /64 prefix, so one client can't rotate through a subnet. */
function ipv6Prefix(address: string): string {
  const [head, tail = ""] = address.split("::");
  const headParts = head ? head.split(":") : [];
  const tailParts = tail ? tail.split(":") : [];
  const missing = 8 - headParts.length - tailParts.length;
  const parts = [...headParts, ...Array<string>(Math.max(0, missing)).fill("0"), ...tailParts];
  return `${parts.slice(0, 4).map((part) => part.padStart(4, "0")).join(":")}::/64`;
}

function normalizeIp(candidate: string | null | undefined): string | null {
  if (!candidate) return null;
  let value = candidate.trim();
  if (value.startsWith("[") && value.includes("]")) value = value.slice(1, value.indexOf("]"));
  else if (value.includes(".") && value.includes(":")) value = value.slice(0, value.lastIndexOf(":"));

  const version = isIP(value);
  if (version === 4) return value;
  if (version === 6) return ipv6Prefix(value.toLowerCase());
  return null;
}

/**
 * Client IP for rate limiting. On Vercel, x-forwarded-for is set by the edge
 * network and client-supplied values are overwritten, so the first entry is
 * trustworthy there. On other hosts, put a proxy in front that does the same.
 */
export function getClientIp(request: Request): string {
  return (
    normalizeIp(request.headers.get("x-forwarded-for")?.split(",")[0]) ??
    normalizeIp(request.headers.get("x-real-ip")) ??
    "unknown"
  );
}

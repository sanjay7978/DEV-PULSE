import { createHash, createHmac, randomBytes } from "node:crypto";

/**
 * Signed-out visitors get a small number of fresh analyses per day. They are
 * counted twice, under a random cookie id and under a salted hash of the IP,
 * so clearing cookies or switching networks alone doesn't reset the count.
 * The HMAC uses a deployment secret when configured. Both daily buckets
 * expire after their one-day window.
 */

export const ANON_COOKIE_NAME = "dp_anon";
export const ANON_COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;
const ANON_ID = /^[A-Za-z0-9_-]{22}$/;
/** Deterministic fallback for local setups. Deployed instances should configure ANON_HASH_SALT. */
const DEFAULT_SALT = "devpulse-anonymous-visitor-v1";

/** The visitor's id from the cookie, or a new random one (`fresh`) to set on the response. */
export function anonymousId(cookieValue: string | undefined): { id: string; fresh: boolean } {
  if (cookieValue && ANON_ID.test(cookieValue)) return { id: cookieValue, fresh: false };
  return { id: randomBytes(16).toString("base64url"), fresh: true };
}

const digest = (value: string) => createHash("sha256").update(value).digest("base64url").slice(0, 32);

/** Namespace-separate HMAC identifiers so daily and hourly buckets cannot be joined by ID. */
export function ipLimitKey(namespace: "analyze:ip" | "analyze:anon:ip" | "report-removal:ip", ip: string, salt = DEFAULT_SALT): string {
  const hash = createHmac("sha256", salt).update(`${namespace}:${ip}`).digest("base64url");
  return `${namespace}:${hash}`;
}

/** Rate-limit keys for one visitor. The IP only ever appears hashed. */
export function anonymousLimitKeys(ip: string, id: string, salt: string = DEFAULT_SALT): { ip: string; id: string } {
  return { ip: ipLimitKey("analyze:anon:ip", ip, salt), id: `analyze:anon:id:${digest(id)}` };
}

export function anonymousCookieHeader(id: string, secure: boolean): string {
  return `${ANON_COOKIE_NAME}=${id}; Path=/; Max-Age=${ANON_COOKIE_MAX_AGE_S}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

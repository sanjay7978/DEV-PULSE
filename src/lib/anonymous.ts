import { createHash, randomBytes } from "node:crypto";

/**
 * Signed-out visitors get a small number of fresh analyses per day. They are
 * counted twice, under a random cookie id and under a salted hash of the IP,
 * so clearing cookies or switching networks alone doesn't reset the count.
 * Neither key can be turned back into the IP or tied to a person, and both
 * rate-limit rows expire with their one-day window.
 */

export const ANON_COOKIE_NAME = "dp_anon";
export const ANON_COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;
const ANON_ID = /^[A-Za-z0-9_-]{22}$/;
/** Used when ANON_HASH_SALT isn't set; a salt only makes the hash harder to brute-force across all IPv4 addresses. */
const DEFAULT_SALT = "devpulse-anonymous-visitor-v1";

/** The visitor's id from the cookie, or a new random one (`fresh`) to set on the response. */
export function anonymousId(cookieValue: string | undefined): { id: string; fresh: boolean } {
  if (cookieValue && ANON_ID.test(cookieValue)) return { id: cookieValue, fresh: false };
  return { id: randomBytes(16).toString("base64url"), fresh: true };
}

const digest = (value: string) => createHash("sha256").update(value).digest("base64url").slice(0, 32);

/** Rate-limit keys for one visitor. The IP only ever appears hashed. */
export function anonymousLimitKeys(ip: string, id: string, salt: string = DEFAULT_SALT): { ip: string; id: string } {
  return { ip: `analyze:anon:ip:${digest(`${salt}:${ip}`)}`, id: `analyze:anon:id:${digest(id)}` };
}

export function anonymousCookieHeader(id: string, secure: boolean): string {
  return `${ANON_COOKIE_NAME}=${id}; Path=/; Max-Age=${ANON_COOKIE_MAX_AGE_S}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

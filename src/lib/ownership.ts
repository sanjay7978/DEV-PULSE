import { createHmac } from "node:crypto";

/**
 * Proof that someone controls a GitHub account, without GitHub sign-in: they
 * put a code in their bio or in a public gist, which only the account's owner
 * can do. Codes are bound to the username, the action and the day, so a code
 * left in a bio can't be reused later or for the opposite action.
 */

export const OWNERSHIP_ACTIONS = ["remove", "restore"] as const;
export type OwnershipAction = (typeof OWNERSHIP_ACTIONS)[number];

const DAY_MS = 86_400_000;

function codeFor(username: string, action: OwnershipAction, day: number, secret: string): string {
  const digest = createHmac("sha256", secret).update(`ownership:${action}:${username.toLowerCase()}:${day}`).digest("hex");
  return `devpulse-${action}-${digest.slice(0, 16)}`;
}

/** Today's code (UTC). It also works for all of the next day. */
export function ownershipCode(username: string, action: OwnershipAction, secret = "devpulse-ownership-v1", now = Date.now()): string {
  return codeFor(username, action, Math.floor(now / DAY_MS), secret);
}

export function hasOwnershipCode(texts: string[], username: string, action: OwnershipAction, secret = "devpulse-ownership-v1", now = Date.now()): boolean {
  const today = Math.floor(now / DAY_MS);
  const codes = [today, today - 1].map((day) => codeFor(username, action, day, secret));
  return texts.some((text) => codes.some((code) => text.includes(code)));
}

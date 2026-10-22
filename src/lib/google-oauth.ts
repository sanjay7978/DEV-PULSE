import { OAuth2Client } from "google-auth-library";
import { getAuthEnv } from "@/lib/env";

export const OAUTH_STATE_COOKIE = "oauth_state";
export const OAUTH_VERIFIER_COOKIE = "oauth_verifier";
/** Where to go after signing in, e.g. back to an invite link. */
export const OAUTH_NEXT_COOKIE = "oauth_next";
export const OAUTH_COOKIE_MAX_AGE_SECONDS = 10 * 60;

export function createGoogleClient(): OAuth2Client {
  const env = getAuthEnv();
  return new OAuth2Client({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI,
  });
}

/** Short-lived, HttpOnly cookies that carry the OAuth state and PKCE verifier across the redirect. */
export function oauthCookieOptions(name: string) {
  return {
    name,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // Lax is required: the callback is a top-level GET navigation from accounts.google.com.
    sameSite: "lax" as const,
    path: "/api/auth",
    maxAge: OAUTH_COOKIE_MAX_AGE_SECONDS,
  };
}

/**
 * A post-login destination, or null. Only same-origin relative paths are
 * allowed, so the login can't be turned into an open redirect.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || value.length > 512 || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const base = "http://devpulse.invalid";
    const url = new URL(value, base);
    return url.origin === base ? `${url.pathname}${url.search}` : null;
  } catch {
    return null;
  }
}

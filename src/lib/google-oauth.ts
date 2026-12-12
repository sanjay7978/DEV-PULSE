import { OAuth2Client } from "google-auth-library";
import { getAuthEnv } from "@/lib/env";

export const OAUTH_RETURN_COOKIE = "oauth_return";
export const OAUTH_STATE_COOKIE = "oauth_state";
export const OAUTH_VERIFIER_COOKIE = "oauth_verifier";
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

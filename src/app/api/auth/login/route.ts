import { authReturnPath } from "@/lib/auth-return";
import { randomBytes } from "node:crypto";
import { CodeChallengeMethod } from "google-auth-library";
import { NextResponse } from "next/server";
import {
  createGoogleClient,
  OAUTH_RETURN_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  oauthCookieOptions,
} from "@/lib/google-oauth";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

export async function GET(request: Request) {
  let client;
  try {
    client = createGoogleClient();
  } catch (error) {
    logger.error("oauth_not_configured", { route: "auth/login", error });
    return NextResponse.redirect(new URL("/?error=auth_unavailable", request.url));
  }

  // state defends against login CSRF; PKCE binds the code to this browser.
  const state = randomBytes(32).toString("base64url");
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();

  const authorizationUrl = client.generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
    prompt: "select_account",
  });

  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set({ ...oauthCookieOptions(OAUTH_STATE_COOKIE), value: state });
  response.cookies.set({ ...oauthCookieOptions(OAUTH_VERIFIER_COOKIE), value: codeVerifier });
  const next = authReturnPath(new URL(request.url).searchParams.get("next"));
  response.cookies.set({ ...oauthCookieOptions(OAUTH_RETURN_COOKIE), value: next ?? "", ...(next ? {} : { maxAge: 0 }) });
  return response;
}

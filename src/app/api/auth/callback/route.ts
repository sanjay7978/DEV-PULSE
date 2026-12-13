import { authReturnPath } from "@/lib/auth-return";
import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";
import { createSession, sessionCookieOptions } from "@/lib/auth";
import { getAuthEnv } from "@/lib/env";
import {
  createGoogleClient,
  OAUTH_RETURN_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  oauthCookieOptions,
} from "@/lib/google-oauth";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function redirectWithError(request: NextRequest, error: string) {
  const response = NextResponse.redirect(new URL(`/?error=${error}`, request.url));
  clearOAuthCookies(response);
  return response;
}

function clearOAuthCookies(response: NextResponse) {
  for (const name of [OAUTH_STATE_COOKIE, OAUTH_VERIFIER_COOKIE, OAUTH_RETURN_COOKIE]) {
    response.cookies.set({ ...oauthCookieOptions(name), value: "", maxAge: 0 });
  }
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  const codeVerifier = request.cookies.get(OAUTH_VERIFIER_COOKIE)?.value;

  // The user pressed "Cancel" on Google's consent screen.
  if (params.get("error")) return redirectWithError(request, "auth_cancelled");

  if (!code || !state || !expectedState || !codeVerifier || !safeEqual(state, expectedState)) {
    return redirectWithError(request, "auth_state_mismatch");
  }

  try {
    const client = createGoogleClient();
    const { tokens } = await client.getToken({ code, codeVerifier });
    if (!tokens.id_token) return redirectWithError(request, "auth_failed");

    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: getAuthEnv().GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      return redirectWithError(request, "auth_unverified_email");
    }

    const profile = {
      email: payload.email,
      name: payload.name ?? payload.email,
      avatar: payload.picture ?? null,
    };
    const user = await prisma.user.upsert({
      where: { googleId: payload.sub },
      update: profile,
      create: { googleId: payload.sub, ...profile },
    });

    const { token, expiresAt } = await createSession(user.id);
    const response = NextResponse.redirect(new URL(authReturnPath(request.cookies.get(OAUTH_RETURN_COOKIE)?.value) ?? "/dashboard", request.url));
    clearOAuthCookies(response);
    response.cookies.set({ ...sessionCookieOptions(expiresAt), value: token });
    return response;
  } catch (error) {
    // Google signed the user in, but the database couldn't be reached to save the account:
    // say sign-in is unavailable rather than that it failed, so nobody retries Google.
    if (error instanceof Prisma.PrismaClientInitializationError) {
      logger.error("oauth_callback_db_unavailable", { route: "auth/callback", error });
      return redirectWithError(request, "auth_unavailable");
    }
    logger.error("oauth_callback_failed", { route: "auth/callback", error });
    return redirectWithError(request, "auth_failed");
  }
}

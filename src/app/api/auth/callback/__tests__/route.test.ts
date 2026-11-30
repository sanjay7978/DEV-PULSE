import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

// Google is stubbed to sign the user in; the database is what fails.
let failure: Error = new Error("unset");
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      upsert: async () => {
        throw failure;
      },
    },
  },
}));
vi.mock("@/lib/auth", () => ({ createSession: vi.fn(), sessionCookieOptions: vi.fn() }));
vi.mock("@/lib/env", () => ({ getAuthEnv: () => ({ GOOGLE_CLIENT_ID: "client" }) }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/google-oauth", () => ({
  OAUTH_STATE_COOKIE: "oauth_state",
  OAUTH_VERIFIER_COOKIE: "oauth_verifier",
  oauthCookieOptions: (name: string) => ({ name, path: "/" }),
  createGoogleClient: () => ({
    getToken: async () => ({ tokens: { id_token: "id" } }),
    verifyIdToken: async () => ({ getPayload: () => ({ sub: "123", email: "dev@example.com", email_verified: true }) }),
  }),
}));

const { GET } = await import("../route");

function callback() {
  const request = new NextRequest("http://localhost:3000/api/auth/callback?code=c&state=s");
  request.cookies.set("oauth_state", "s");
  request.cookies.set("oauth_verifier", "v");
  return GET(request);
}

describe("Google sign-in callback", () => {
  it("says sign-in is unavailable when the database can't be reached", async () => {
    failure = new Prisma.PrismaClientInitializationError("Can't reach database server at `localhost:55432`", "6.0.0");
    const response = await callback();
    expect(response.headers.get("location")).toBe("http://localhost:3000/?error=auth_unavailable");
  });

  it("keeps the generic error for anything else", async () => {
    failure = new Error("boom");
    const response = await callback();
    expect(response.headers.get("location")).toBe("http://localhost:3000/?error=auth_failed");
  });
});

import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

// Google is stubbed to sign the user in; the database is what fails.
let failure: Error | undefined;
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      upsert: async () => {
        if (failure) throw failure;
        return { id: "developer" };
      },
    },
  },
}));
vi.mock("@/lib/auth", () => ({
  createSession: async () => ({ token: "session", expiresAt: new Date("2099-01-01") }),
  sessionCookieOptions: () => ({ name: "session_token", path: "/" }),
}));
vi.mock("@/lib/env", () => ({ getAuthEnv: () => ({ GOOGLE_CLIENT_ID: "client" }) }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/google-oauth", () => ({
  OAUTH_RETURN_COOKIE: "oauth_return",
  OAUTH_STATE_COOKIE: "oauth_state",
  OAUTH_VERIFIER_COOKIE: "oauth_verifier",
  oauthCookieOptions: (name: string) => ({ name, path: "/" }),
  createGoogleClient: () => ({
    getToken: async () => ({ tokens: { id_token: "id" } }),
    verifyIdToken: async () => ({ getPayload: () => ({ sub: "123", email: "dev@example.com", email_verified: true }) }),
  }),
}));

const { GET } = await import("../route");

function callback(destination?: string) {
  const request = new NextRequest("http://localhost:3000/api/auth/callback?code=c&state=s");
  request.cookies.set("oauth_state", "s");
  request.cookies.set("oauth_verifier", "v");
  if (destination) request.cookies.set("oauth_return", destination);
  return GET(request);
}

describe("Google sign-in callback", () => {
  it("returns a signed-in visitor to the requested report tab", async () => {
    failure = undefined;
    const response = await callback("/report/alice#interview");
    expect(response.headers.get("location")).toBe("http://localhost:3000/report/alice#interview");
    expect(response.cookies.get("session_token")?.value).toBe("session");
    expect(response.cookies.get("oauth_return")?.value).toBe("");
  });

  it("ignores a redirect destination outside the app", async () => {
    failure = undefined;
    const response = await callback("//example.org/profile");
    expect(response.headers.get("location")).toBe("http://localhost:3000/dashboard");
  });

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

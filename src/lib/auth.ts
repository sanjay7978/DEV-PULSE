import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE_NAME = "session_token";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1_000;

// 32 random bytes, base64url-encoded → 43 characters.
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface SessionUser {
  userId: string;
  sessionId: string;
  name: string;
  email: string;
  avatar: string | null;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionCookieOptions(expires: Date) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}

/** Creates a session row and returns the raw token for the cookie. Only its hash is stored. */
export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.$transaction([
    // Housekeeping: drop this user's expired sessions on each login.
    prisma.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } }),
    prisma.session.create({ data: { tokenHash: hashSessionToken(token), userId, expiresAt } }),
  ]);

  return { token, expiresAt };
}

export async function getSessionUserFromToken(token: string | undefined): Promise<SessionUser | null> {
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: { id: true, expiresAt: true, user: { select: { id: true, name: true, email: true, avatar: true } } },
  });
  if (!session || session.expiresAt <= new Date()) return null;

  return {
    userId: session.user.id,
    sessionId: session.id,
    name: session.user.name,
    email: session.user.email,
    avatar: session.user.avatar,
  };
}

/** Reads the session cookie in a server component, route handler, or server action. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  return getSessionUserFromToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
}

/** For protected pages: prompts for sign-in and preserves the requested destination. */
export async function requireSessionUser(destination: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/?${new URLSearchParams({ signIn: destination })}`);
  return user;
}

export async function deleteSessionByToken(token: string | undefined): Promise<void> {
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return;
  await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
}

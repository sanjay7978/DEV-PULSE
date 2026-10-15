import { NextResponse, type NextRequest } from "next/server";
import { deleteSessionByToken, SESSION_COOKIE_NAME, sessionCookieOptions } from "@/lib/auth";
import { isSameOrigin } from "@/lib/request";

export const runtime = "nodejs";

// POST only: a GET logout can be triggered by any third-party page (<img src>).
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Cross-origin request rejected" } }, { status: 403 });
  }

  await deleteSessionByToken(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  // 303 turns the form POST into a GET of the landing page.
  const response = NextResponse.redirect(new URL("/", request.url), 303);
  response.cookies.set({ ...sessionCookieOptions(new Date(0)), value: "", maxAge: 0 });
  return response;
}

import { AppError } from "@/lib/errors";

export const SOURCE_TIMEOUT_MS = 15_000;
const USER_AGENT = "DevPulse/1.0 (+https://dev-pulse-alpha-nine.vercel.app)";

export const unavailable = (platform: string) => new AppError(`${platform} isn't responding right now. Please try again in a few minutes.`, 503, "CODING_PROFILE_UNAVAILABLE");
export const notFound = (platform: string, handle: string) => new AppError(`No ${platform} account named "${handle}" exists. Check the spelling.`, 404, "CODING_PROFILE_NOT_FOUND");

/** GET/POST JSON from a public API with a timeout; network errors and 5xx become a friendly 503. */
export async function fetchJson(url: string, platform: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...init.headers },
      signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw unavailable(platform);
  }
  if (response.status >= 500 || response.status === 429 || response.status === 403) throw unavailable(platform);
  const body: unknown = await response.json().catch(() => null);
  if (body === null) throw unavailable(platform);
  return { status: response.status, body };
}

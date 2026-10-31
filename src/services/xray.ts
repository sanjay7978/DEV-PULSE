import { AppError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";
import { consumeRateLimits } from "@/lib/rate-limit";
import { type AnalysisResult, type XrayResponse, xrayResponseSchema } from "@/lib/schemas";
import { buildXray, XRAY_VERSION } from "@/lib/xray";
import { type CachedXray, getCachedXray, storeXray } from "@/lib/xray-cache";
import { fetchXrayFiles } from "@/services/github/xray-files";

/**
 * Resolves one Repo X-ray: from the cache, or read from GitHub and drawn.
 * Only repos in the stored report's projects are ever read.
 */

const HOUR_MS = 60 * 60 * 1_000;
/** GitHub reads for X-rays across all visitors; the token's quota is shared with analyses and proofs. */
const XRAY_FETCHES_PER_HOUR = 200;

export function reportProject(report: AnalysisResult, repo: string) {
  return report.projects.find((item) => item.name === repo) ?? null;
}

export async function resolveXray(report: AnalysisResult, repo: string, log: Logger): Promise<{ xray: CachedXray; cached: boolean }> {
  const username = report.profile.username;
  const project = reportProject(report, repo);
  if (!project) throw new AppError("That repository isn't part of this report.", 404, "XRAY_NOT_FOUND");

  const cached = await getCachedXray(username, repo, XRAY_VERSION);
  if (cached) return { xray: cached, cached: true };

  const limit = await consumeRateLimits([{ key: "xray:global:hour", limit: XRAY_FETCHES_PER_HOUR, windowMs: HOUR_MS }]);
  if (!limit.allowed) throw new AppError("Too many X-rays were opened in the last hour. Please try again later.", 429, "RATE_LIMITED", Math.ceil((limit.resetAt.getTime() - Date.now()) / 1_000));

  const files = await fetchXrayFiles(username, repo);
  if (!files) throw new AppError(`${repo} is no longer on GitHub`, 404, "XRAY_NOT_FOUND");
  const value = { repoUrl: project.url, xray: buildXray(files, project.technologies) };
  await storeXray(username, repo, XRAY_VERSION, value).catch((error) => log.error("xray_store_failed", { error }));
  return { xray: { ...value, descriptions: null, fetchedAt: new Date().toISOString() }, cached: false };
}

export function xrayResponse(report: AnalysisResult, repo: string, xray: CachedXray): XrayResponse {
  return xrayResponseSchema.parse({
    username: report.profile.username,
    repo,
    repoUrl: xray.repoUrl,
    xray: xray.xray,
    descriptions: xray.descriptions,
    fetchedAt: xray.fetchedAt,
  });
}

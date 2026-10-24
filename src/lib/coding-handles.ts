import { z } from "zod";

/**
 * LeetCode usernames and Codeforces handles: what people paste (a handle,
 * "@handle", or a profile link) normalized to the bare handle. Client-safe.
 */

export const CODING_PLATFORMS = ["leetcode", "codeforces"] as const;
export type CodingPlatform = (typeof CODING_PLATFORMS)[number];
export const PLATFORM_LABELS: Record<CodingPlatform, string> = { leetcode: "LeetCode", codeforces: "Codeforces" };

const PATTERNS: Record<CodingPlatform, RegExp> = {
  leetcode: /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,39}$/,
  codeforces: /^[A-Za-z0-9_.-]{3,24}$/,
};

const PROFILE_PREFIX: Record<CodingPlatform, RegExp> = {
  leetcode: /^(?:https?:\/\/)?(?:www\.)?leetcode\.com\/(?:u\/)?/i,
  codeforces: /^(?:https?:\/\/)?(?:www\.)?codeforces\.com\/profile\//i,
};

/** "https://leetcode.com/u/priya_k/" → "priya_k". Returns the input unchanged when it isn't a link. */
export function normalizeHandle(platform: CodingPlatform, input: string): string {
  return input.trim().replace(/^@/, "").replace(PROFILE_PREFIX[platform], "").replace(/[/?#].*$/, "");
}

export function handleSchema(platform: CodingPlatform) {
  return z
    .string()
    .trim()
    .regex(PATTERNS[platform], platform === "leetcode" ? "Enter a valid LeetCode username" : "Enter a valid Codeforces handle");
}

/** Optional handle field for forms: "" → null, links and "@" accepted. */
export function optionalHandleSchema(platform: CodingPlatform) {
  return z
    .string()
    .optional()
    .transform((value) => (value && value.trim() ? normalizeHandle(platform, value) : null))
    .pipe(handleSchema(platform).nullable());
}

export function profileUrl(platform: CodingPlatform, handle: string): string {
  return platform === "leetcode" ? `https://leetcode.com/u/${encodeURIComponent(handle)}/` : `https://codeforces.com/profile/${encodeURIComponent(handle)}`;
}

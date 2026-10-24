export const E2E_PORT = Number(process.env.E2E_PORT ?? 3200);
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://postgres:devpulse@localhost:55432/devpulse";
export const STORAGE_STATE = "e2e/.auth/user.json";
/** A second signed-in user who owns a workspace the main user is not in. */
export const OUTSIDER_STORAGE_STATE = "e2e/.auth/outsider.json";
export const OUTSIDER_NAME = "Olive Outsider";
export const OUTSIDER_WORKSPACE = { name: "Other Company", slug: "other-company" };
/** A valid invite into the outsider's workspace (test-only token, seeded as its hash). */
export const SEEDED_INVITE_TOKEN = "e2e-invite-token-00000000000000000000000000";

/** Profiles seeded into the analysis cache. */
export const CACHED_USER = "sanjay7978";
export const SECOND_USER = "e2e-fixture";
/** Not cached: analyzing it needs GitHub, which the e2e server has no token for. */
export const UNCACHED_USER = "not-in-cache";

/** A workspace the main user owns, for the hiring flows. */
export const HIRING_WORKSPACE = { name: "E2E Hiring", slug: "e2e-hiring" };
/** Seeded inside the outsider's workspace: the main user must never reach them. */
export const FOREIGN_IDS = { job: "e2e-foreign-job", candidate: "e2e-foreign-candidate", application: "e2e-foreign-application" };

/** Coding profiles seeded into the cache (the e2e server never fetches LeetCode or Codeforces). */
export const CODING = { leetcode: "e2e_leet", codeforces: "e2e_cf", unfetched: "e2e_never_fetched" };

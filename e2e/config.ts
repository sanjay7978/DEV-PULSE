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

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3200);
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://postgres:devpulse@localhost:55432/devpulse";
export const STORAGE_STATE = "e2e/.auth/user.json";

/** Profiles seeded into the analysis cache. */
export const CACHED_USER = "sanjay7978";
export const SECOND_USER = "e2e-fixture";
/** Not cached: analyzing it needs GitHub, which the e2e server has no token for. */
export const UNCACHED_USER = "not-in-cache";

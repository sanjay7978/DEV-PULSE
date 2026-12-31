export const E2E_PORT = Number(process.env.E2E_PORT ?? 3200);
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://postgres:devpulse@localhost:55432/devpulse";
export const STORAGE_STATE = "e2e/.auth/user.json";

/** Profiles seeded into the analysis cache. */
export const CACHED_USER = "sanjay7978";
export const SECOND_USER = "e2e-fixture";
export const LEGACY_USER = "e2e-legacy";
export const LEGACY_VERSION = "2026.12.4";
/** Has a cached report, but its owner asked for no report: nothing may show it. */
export const REMOVED_USER = "e2e-removed";
/** Session of a throwaway user, for the test that deletes its account. */
export const DELETABLE_SESSION_TOKEN = "e2eDeletableAccountSession0000000000000000a";
/** Not cached: analyzing it needs GitHub, which the e2e server has no token for. */
export const UNCACHED_USER = "not-in-cache";

/** A sample resume for the seeded profile. Its claims are seeded as a cached LLM extraction, so e2e checks run offline. */
export const RESUME_TEXT_FIXTURE = "e2e/fixtures/resume-sanjay.txt";
/** The same resume as a PDF; its extracted text differs in whitespace, so it falls back to keyword rules. */
export const RESUME_PDF_FIXTURE = "e2e/fixtures/resume-sanjay.pdf";

/** A roadmap owned by another seeded user; the e2e user must never see it. */
export const OTHER_ROADMAP_ID = "e2eotherroadmap0000000000";

/** A recruiter link owned by another seeded user: revoking it must 404, opening it works (anyone with the link). */
export const OTHER_RECRUITER_LINK_ID = "e2eotherrecruiterlink0000";
/** An expired recruiter link token (22 characters): the page must 404. */
export const EXPIRED_RECRUITER_TOKEN = "e2eExpiredRecruiter000";

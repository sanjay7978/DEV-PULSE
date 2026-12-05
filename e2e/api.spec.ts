import { expect, test } from "@playwright/test";
import { CACHED_USER, STORAGE_STATE } from "./config";

test.describe("API guards", () => {
  test("visitors get a stored report without signing in, and bad input is still a 400", async ({ request, baseURL }) => {
    const response = await request.post("/api/analyze", { data: { username: CACHED_USER }, headers: { Origin: baseURL! } });
    expect(response.status()).toBe(200);
    expect((await response.json()).profile.username).toBe(CACHED_USER);
    expect(response.headers()["x-request-id"]).toBeTruthy();
    const invalid = await request.post("/api/analyze", { data: { username: "-bad-" }, headers: { Origin: baseURL! } });
    expect(invalid.status()).toBe(400);
  });

  test("cross-origin POSTs are rejected", async ({ request }) => {
    const response = await request.post("/api/analyze", { data: { username: "octocat" }, headers: { Origin: "https://evil.example" } });
    expect(response.status()).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
  });

  test("job match requires a session", async ({ request, baseURL }) => {
    const response = await request.post("/api/job-match", {
      data: { username: "octocat", jobDescription: "x".repeat(60) },
      headers: { Origin: baseURL! },
    });
    expect(response.status()).toBe(401);
  });

  test("profile chat requires a session", async ({ request, baseURL }) => {
    const response = await request.post("/api/profile-chat", { data: { username: "octocat", question: "Anything?" }, headers: { Origin: baseURL! } });
    expect(response.status()).toBe(401);
  });

  test("logout is POST-only", async ({ request }) => {
    const response = await request.get("/api/auth/logout", { maxRedirects: 0 });
    expect(response.status()).toBe(405);
  });
});

test.describe("API with a session", () => {
  test.use({ storageState: STORAGE_STATE });

  test("invalid usernames are a 400 with a validation error", async ({ request, baseURL }) => {
    const response = await request.post("/api/analyze", { data: { username: "-bad--name-" }, headers: { Origin: baseURL! } });
    expect(response.status()).toBe(400);
    expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
  });

  test("job match validates input and needs an analyzed profile", async ({ request, baseURL }) => {
    const headers = { Origin: baseURL! };
    const tooShort = await request.post("/api/job-match", { data: { username: "sanjay7978", jobDescription: "React" }, headers });
    expect(tooShort.status()).toBe(400);
    expect((await tooShort.json()).error.code).toBe("VALIDATION_ERROR");

    const jobDescription = "Requirements: TypeScript, React, PostgreSQL, and automated testing. Nice to have: Docker.";
    const missing = await request.post("/api/job-match", { data: { username: "nobody-analyzed-this", jobDescription }, headers });
    expect(missing.status()).toBe(404);
    expect((await missing.json()).error.code).toBe("REPORT_NOT_FOUND");

    const ok = await request.post("/api/job-match", { data: { username: "sanjay7978", jobDescription }, headers });
    expect(ok.status()).toBe(200);
    const result = await ok.json();
    expect(result.source).toBe("rules");
    expect(result.fitScore).toBeGreaterThan(0);
  });

  test("malformed JSON is a 400", async ({ request, baseURL }) => {
    const response = await request.post("/api/analyze", {
      // A Buffer is sent as-is; a string would be JSON-encoded into valid JSON.
      data: Buffer.from("{not json"),
      headers: { Origin: baseURL!, "Content-Type": "application/json" },
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).error.code).toBe("INVALID_JSON");
  });
});

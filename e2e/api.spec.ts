import { expect, test } from "@playwright/test";
import { STORAGE_STATE } from "./config";

test.describe("API guards", () => {
  test("analyze requires a session", async ({ request, baseURL }) => {
    const response = await request.post("/api/analyze", { data: { username: "octocat" }, headers: { Origin: baseURL! } });
    expect(response.status()).toBe(401);
    expect((await response.json()).error.code).toBe("UNAUTHORIZED");
    expect(response.headers()["x-request-id"]).toBeTruthy();
  });

  test("cross-origin POSTs are rejected", async ({ request }) => {
    const response = await request.post("/api/analyze", { data: { username: "octocat" }, headers: { Origin: "https://evil.example" } });
    expect(response.status()).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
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

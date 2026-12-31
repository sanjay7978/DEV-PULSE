import { beforeEach, describe, expect, it, vi } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import type { Logger } from "@/lib/logger";
import { consumeRateLimits } from "@/lib/rate-limit";
import { analysisResultSchema } from "@/lib/schemas";
import { cleanupExpiredVivaSets, getVivaSet, storeVivaSet } from "@/lib/viva-cache";
import { configuredProviders } from "@/services/ai/fallback";
import { fetchVivaFiles, fetchVivaLineAuthors } from "@/services/github/viva-files";
import { resolveViva } from "@/services/viva";

vi.mock("@/lib/rate-limit", () => ({ consumeRateLimits: vi.fn() }));
vi.mock("@/lib/viva-cache", () => ({ getVivaSet: vi.fn(), storeVivaSet: vi.fn(), cleanupExpiredVivaSets: vi.fn() }));
vi.mock("@/services/github/viva-files", () => ({ fetchVivaFiles: vi.fn(), fetchVivaLineAuthors: vi.fn() }));
vi.mock("@/services/ai/fallback", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/services/ai/fallback")>(),
  configuredProviders: vi.fn(),
}));

const report = analysisResultSchema.parse(demoReport);
const log: Logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => log };
const allow = (allowed: boolean) => ({
  allowed,
  rule: { key: "test", limit: 1, windowMs: 1000 },
  count: 1,
  remaining: 0,
  resetAt: new Date(),
});

describe("resolveViva", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(consumeRateLimits).mockResolvedValue(allow(true));
    vi.mocked(getVivaSet).mockResolvedValue(null);
    vi.mocked(cleanupExpiredVivaSets).mockResolvedValue(undefined);
    vi.mocked(configuredProviders).mockReturnValue([]);
  });

  it("skips the shared meter and reads when the user has exhausted their quota", async () => {
    vi.mocked(consumeRateLimits).mockResolvedValueOnce(allow(false));
    await expect(resolveViva(report, log, { userId: "test" })).rejects.toMatchObject({ statusCode: 429 });
    expect(consumeRateLimits).toHaveBeenCalledTimes(1);
    expect(fetchVivaFiles).not.toHaveBeenCalled();
  });

  it("waits for a set another instance is generating instead of generating a second one", async () => {
    const published = { id: "b716a923-1262-482a-92e9-9c3af3f2f775", analyzedAt: report.meta.analyzedAt, source: "rules" as const, questions: [], generatedAt: report.meta.analyzedAt, partial: false };
    vi.mocked(consumeRateLimits)
      .mockResolvedValueOnce(allow(true)) // per-user quota
      .mockResolvedValueOnce(allow(false)); // the generation claim is held elsewhere
    vi.mocked(getVivaSet).mockResolvedValueOnce(null).mockResolvedValueOnce(published as never);
    const { response, cached } = await resolveViva(report, log, { userId: "test" });
    expect(cached).toBe(true);
    expect(response.id).toBe(published.id);
    expect(fetchVivaFiles).not.toHaveBeenCalled();
    expect(vi.mocked(consumeRateLimits).mock.calls[1][0][0]).toMatchObject({ limit: 1, key: expect.stringMatching(/^viva:generate:/) });
  });

  it("does not publish an empty set when GitHub reads fail", async () => {
    vi.mocked(fetchVivaFiles).mockRejectedValue(new Error("Timeout"));
    await expect(resolveViva(report, log, { userId: "test" })).rejects.toMatchObject({ statusCode: 503 });
    expect(storeVivaSet).not.toHaveBeenCalled();
  });

  it("does not return a set when persistence fails", async () => {
    vi.mocked(fetchVivaFiles).mockResolvedValue({ commit: "abc123", files: [] });
    vi.mocked(storeVivaSet).mockRejectedValue(new Error("Write failed"));
    await expect(resolveViva(report, log, { userId: "test" })).rejects.toThrow("Write failed");
    expect(cleanupExpiredVivaSets).not.toHaveBeenCalled();
  });

  it("filters commit mode to excerpts with a majority attributed to this profile", async () => {
    const id = "b716a923-1262-482a-92e9-9c3af3f2f775";
    const text = Array.from({ length: 32 }, (_, index) => `const value${index} = ${index};`).join("\n");
    vi.mocked(fetchVivaFiles).mockResolvedValue({ commit: "abc123", files: [{ path: "handler.ts", text }, { path: "other.ts", text }] });
    const authors = (login: string) => new Map(Array.from({ length: 32 }, (_, index) => [index + 1, login]));
    vi.mocked(fetchVivaLineAuthors).mockResolvedValue(new Map([
      ["handler.ts", authors(report.profile.username.toUpperCase())],
      ["other.ts", authors("someone-else")],
    ]));
    vi.mocked(storeVivaSet).mockResolvedValue({ id, generatedAt: report.meta.analyzedAt });

    const { response } = await resolveViva(report, log, { userId: "test", codeMode: "commit" });
    expect(vi.mocked(getVivaSet)).toHaveBeenCalledWith(report.profile.username, report.meta.analyzedAt, "commit");
    expect(vi.mocked(storeVivaSet).mock.calls[0]?.[2]).toBe("commit");
    const shown = response.questions.flatMap(({ snippet }) => (snippet ? [snippet] : []));
    expect(shown).not.toHaveLength(0);
    expect(response.reason).toBeNull();
    for (const snippet of shown) {
      expect(snippet).toMatchObject({ path: "handler.ts", authorship: { profileLines: 24, attributedLines: 24, codeLines: 24 } });
    }
  });

  it("falls back to project questions, with the reason, when no source file is readable", async () => {
    vi.mocked(fetchVivaFiles).mockResolvedValue({ commit: "abc123", files: [] });
    vi.mocked(storeVivaSet).mockResolvedValue({ id: "b716a923-1262-482a-92e9-9c3af3f2f775", generatedAt: report.meta.analyzedAt });
    const { response } = await resolveViva(report, log, { userId: "test" });
    expect(response.questions.length).toBeGreaterThanOrEqual(3);
    expect(response.questions.every((question) => question.snippet === null)).toBe(true);
    expect(response.reason).toContain("couldn't find readable source files");
  });

  it("reports unavailable commit evidence separately from a completed sample", async () => {
    vi.mocked(fetchVivaFiles).mockResolvedValue({ commit: "abc123", files: [{ path: "handler.ts", text: "code" }] });
    vi.mocked(fetchVivaLineAuthors).mockRejectedValue(new Error("Timeout"));

    await expect(resolveViva(report, log, { userId: "test", codeMode: "commit" })).rejects.toMatchObject({
      statusCode: 503,
      message: expect.stringContaining("commit history"),
    });
    expect(storeVivaSet).not.toHaveBeenCalled();
  });

  it("shares one publication and one shared GitHub charge across concurrent starts", async () => {
    const id = "b716a923-1262-482a-92e9-9c3af3f2f775";
    vi.mocked(fetchVivaFiles).mockResolvedValue({ commit: "abc123", files: [] });
    vi.mocked(storeVivaSet).mockResolvedValue({ id, generatedAt: report.meta.analyzedAt });
    const results = await Promise.all([
      resolveViva(report, log, { userId: "first" }),
      resolveViva(report, log, { userId: "second" }),
    ]);

    expect(results.map(({ response }) => response.id)).toEqual([id, id]);
    expect(storeVivaSet).toHaveBeenCalledTimes(1);
    expect(vi.mocked(consumeRateLimits).mock.calls.filter(([rules]) => rules[0].key === "viva:global:hour")).toHaveLength(1);
  });
});

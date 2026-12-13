import { afterEach, describe, expect, it, vi } from "vitest";
import { githubGraphQL } from "../client";

vi.mock("@/lib/env", () => ({ getGitHubEnv: () => ({ GITHUB_TOKEN: "test-token" }) }));
afterEach(() => vi.unstubAllGlobals());

describe("GitHub request deadline and cost", () => {
  it("aborts in-flight work and skips subsequent work once the shared deadline expires", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn((_input: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);
    const options = { signal: controller.signal };
    const request = githubGraphQL("query Test { viewer { login } }", {}, 20_000, options);
    controller.abort(new Error("shared deadline"));
    await expect(request).rejects.toMatchObject({ code: "GITHUB_TIMEOUT" });
    await expect(githubGraphQL("query Test { viewer { login } }", {}, 20_000, options)).rejects.toMatchObject({ code: "GITHUB_TIMEOUT" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports requests and cost for successful partial-data responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      data: { rateLimit: { cost: 7 }, project: null },
      errors: [{ type: "NOT_FOUND", message: "Missing project" }],
    })));
    const options = { onRequest: vi.fn(), onGraphQLCost: vi.fn() };
    const result = await githubGraphQL("query Test { rateLimit { cost } }", {}, 20_000, options);
    expect(result.errors).toHaveLength(1);
    expect(options.onRequest).toHaveBeenCalledTimes(1);
    expect(options.onGraphQLCost).toHaveBeenCalledWith(7);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { ownershipCode } from "@/lib/ownership";
import { POST } from "../route";

const mocks = vi.hoisted(() => ({ isOptedOut: vi.fn(), removeProfile: vi.fn(), restoreProfile: vi.fn(), consume: vi.fn(), graphql: vi.fn() }));
vi.mock("@/lib/opt-out", () => ({ isOptedOut: mocks.isOptedOut, removeProfile: mocks.removeProfile, restoreProfile: mocks.restoreProfile }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimits: mocks.consume, rateLimitHeaders: () => ({ "Retry-After": "60" }) }));
vi.mock("@/lib/env", () => ({ getRateLimitEnv: () => ({ ANON_HASH_SALT: "secret" }) }));
vi.mock("@/services/github/client", () => ({ githubGraphQL: mocks.graphql }));

const send = (body: unknown) => POST(new Request("http://localhost/api/report-removal", { method: "POST", headers: { origin: "http://localhost", host: "localhost" }, body: JSON.stringify(body) }), undefined as never);
const github = (bio: string | null, gists: unknown[] = [], login = "Dev") => mocks.graphql.mockResolvedValue({ data: { user: { login, bio, gists: { nodes: gists } } } });
const code = (action: "remove" | "restore") => ownershipCode("dev", action, "secret");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.consume.mockResolvedValue({ allowed: true });
  mocks.isOptedOut.mockResolvedValue(false);
});

describe("POST /api/report-removal", () => {
  it("hands out a code without touching GitHub or any data", async () => {
    expect(await (await send({ username: "dev", step: "code" })).json()).toEqual({ removed: false, code: code("remove") });
    expect(mocks.graphql).not.toHaveBeenCalled();
    expect(mocks.removeProfile).not.toHaveBeenCalled();
  });

  it("removes the report once the code is in the bio", async () => {
    github(`hello ${code("remove")}`);
    expect(await (await send({ username: "dev", step: "verify" })).json()).toEqual({ removed: true, code: null });
    expect(mocks.removeProfile).toHaveBeenCalledWith("dev");
  });

  it("accepts the code in a public gist", async () => {
    github(null, [null, { description: "", files: [null, { name: "a.txt", text: code("remove") }] }]);
    expect((await send({ username: "dev", step: "verify" })).status).toBe(200);
  });

  it("deletes nothing when the code is missing, or proves another account", async () => {
    github("just a bio");
    expect((await send({ username: "dev", step: "verify" })).status).toBe(403);
    github(code("remove"), [], "renamed");
    expect((await send({ username: "dev", step: "verify" })).status).toBe(404);
    github(ownershipCode("attacker", "remove", "secret"));
    expect((await send({ username: "dev", step: "verify" })).status).toBe(403);
    expect(mocks.removeProfile).not.toHaveBeenCalled();
  });

  it("undoes a removal only with the matching code", async () => {
    mocks.isOptedOut.mockResolvedValue(true);
    github(code("remove"));
    expect((await send({ username: "dev", step: "verify" })).status).toBe(403);
    github(code("restore"));
    expect(await (await send({ username: "dev", step: "verify" })).json()).toEqual({ removed: false, code: null });
    expect(mocks.restoreProfile).toHaveBeenCalledWith("dev");
  });

  it("limits checks per IP", async () => {
    mocks.consume.mockResolvedValue({ allowed: false });
    expect((await send({ username: "dev", step: "verify" })).status).toBe(429);
    expect(mocks.graphql).not.toHaveBeenCalled();
  });
});

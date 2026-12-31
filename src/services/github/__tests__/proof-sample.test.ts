import { describe, expect, it, vi } from "vitest";
import { repo } from "@/engine/__tests__/fixtures";
import { githubGraphQL } from "../client";
import { fetchSamples, fetchTrees } from "../proof-sample";

vi.mock("../client", async (original) => ({ ...(await original<typeof import("../client")>()), githubGraphQL: vi.fn() }));

describe("proof source revision", () => {
  it("reads tree and source data from the same commit and preserves complete blob IDs", async () => {
    const name = "project";
    const oid = "a".repeat(40);
    const project = repo({
      name,
      rootEntries: [{ name: "src", type: "tree" }],
      head: { oid, committedAt: "2026-10-10T00:00:00Z", passingSteps: null },
    });
    const graph = vi.mocked(githubGraphQL);
    graph.mockResolvedValueOnce({
      data: { r0: { d0: { entries: [{ name: "main.ts", type: "blob", object: { byteSize: 300, oid: "blob-sha" } }] } } },
      errors: [],
    }).mockResolvedValueOnce({
      data: { r0: { f0: { text: "export {};", isBinary: false } } },
      errors: [],
    });
    expect((await fetchTrees("owner", [project])).get(name)).toEqual([{ path: "src/main.ts", size: 300, oid: "blob-sha" }]);
    expect(graph.mock.calls[0][0]).toContain(`"${oid}:src"`);

    const sources = await fetchSamples("owner", new Map([[name, ["src/main.ts"]]]), undefined, new Map([[name, oid]]));
    expect(sources.get(name)).toEqual({ "src/main.ts": "export {};" });
    expect(graph.mock.calls[1][0]).toContain(`"${oid}:src/main.ts"`);
  });
});

import { expect, it, vi } from "vitest";
import fixture from "@/lib/__tests__/fixtures/sample-report.json";
import { analysisResultSchema } from "@/lib/schemas";
import { ensureProfileIndex } from "@/services/rag/index";

vi.mock("@/lib/prisma", () => {
  const profileChunk = { findFirst: vi.fn().mockResolvedValue(null), deleteMany: vi.fn(), createMany: vi.fn() };
  let held = false;
  return {
    prisma: {
      profileChunk,
      async $transaction<T>(run: (tx: {
        profileChunk: typeof profileChunk;
        $queryRaw: () => Promise<Array<{ acquired: boolean }>>;
      }) => Promise<T>) {
        const acquired = !held;
        if (acquired) held = true;
        try {
          return await run({ profileChunk, $queryRaw: async () => [{ acquired }] });
        } finally {
          if (acquired) held = false;
        }
      },
    },
  };
});

it("does not repeat external reads while another request is building the same index", async () => {
  const report = analysisResultSchema.parse(fixture);
  let resume!: () => void;
  let started!: () => void;
  const waiting = new Promise<void>((resolve) => { resume = resolve; });
  const reading = new Promise<void>((resolve) => { started = resolve; });
  const readmes = vi.fn(async () => {
    started();
    await waiting;
    return new Map<string, string>();
  });
  const first = ensureProfileIndex(report, { embedder: null, readmes });
  try {
    await reading;
    await expect(ensureProfileIndex(report, { embedder: null, readmes })).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      retryAfterSeconds: 3,
    });
    expect(readmes).toHaveBeenCalledTimes(1);
  } finally {
    resume();
    await expect(first).resolves.toMatchObject({ rebuilt: true });
  }
});

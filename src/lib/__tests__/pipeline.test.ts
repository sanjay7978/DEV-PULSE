import { describe, expect, it } from "vitest";
import { candidateInputSchema, createCandidateRequestSchema, importRequestSchema, jobInputSchema, moveApplicationRequestSchema, noteRequestSchema } from "@/lib/hire-schemas";
import { countStages, emptyColumns, moveCard, stageOf, toColumns } from "@/lib/pipeline";
import { timeAgo } from "@/lib/time";

function board() {
  const columns = emptyColumns();
  columns.applied = ["a", "b", "c"];
  columns.interview = ["x"];
  return columns;
}

describe("toColumns", () => {
  it("groups by stage and orders by position, ties in input order", () => {
    const columns = toColumns([
      { id: "late", stage: "applied", position: 5 },
      { id: "first", stage: "applied", position: 0 },
      { id: "tie-1", stage: "screened", position: 1 },
      { id: "tie-2", stage: "screened", position: 1 },
    ]);
    expect(columns.applied).toEqual(["first", "late"]);
    expect(columns.screened).toEqual(["tie-1", "tie-2"]);
    expect(columns.rejected).toEqual([]);
  });
});

describe("moveCard", () => {
  it("moves across columns to an index", () => {
    const next = moveCard(board(), "b", "interview", 0);
    expect(next.applied).toEqual(["a", "c"]);
    expect(next.interview).toEqual(["b", "x"]);
  });

  it("reorders within a column", () => {
    expect(moveCard(board(), "a", "applied", 2).applied).toEqual(["b", "c", "a"]);
    expect(moveCard(board(), "c", "applied", 0).applied).toEqual(["c", "a", "b"]);
  });

  it("clamps the index and appends when it is out of range", () => {
    expect(moveCard(board(), "a", "interview", 99).interview).toEqual(["x", "a"]);
    expect(moveCard(board(), "a", "interview", -3).interview).toEqual(["a", "x"]);
    expect(moveCard(board(), "a", "interview", Number.NaN).interview).toEqual(["x", "a"]);
  });

  it("doesn't mutate its input and ignores unknown ids", () => {
    const columns = board();
    const snapshot = JSON.stringify(columns);
    moveCard(columns, "a", "offer", 0);
    expect(JSON.stringify(columns)).toBe(snapshot);
    expect(moveCard(columns, "nope", "offer", 0)).toBe(columns);
  });

  it("keeps every card exactly once", () => {
    let columns = board();
    for (const [id, stage, index] of [["a", "offer", 0], ["x", "applied", 1], ["a", "rejected", 0], ["c", "rejected", 0]] as const) {
      columns = moveCard(columns, id, stage, index);
    }
    expect(Object.values(columns).flat().sort()).toEqual(["a", "b", "c", "x"]);
    expect(stageOf(columns, "a")).toBe("rejected");
    expect(columns.rejected).toEqual(["c", "a"]);
  });
});

describe("countStages", () => {
  it("counts per stage", () => {
    const counts = countStages(["applied", "applied", "hired"]);
    expect(counts.total).toBe(3);
    expect(counts.byStage.applied).toBe(2);
    expect(counts.byStage.hired).toBe(1);
    expect(counts.byStage.offer).toBe(0);
  });
});

describe("hiring schemas", () => {
  const job = { title: "SDE Intern", type: "internship", status: "open", rolePreset: "backend" };

  it("normalizes optional job fields to null", () => {
    expect(jobInputSchema.parse({ ...job, location: "  ", description: "" })).toMatchObject({ location: null, description: null });
    expect(jobInputSchema.parse({ ...job, location: " Pune " }).location).toBe("Pune");
  });

  it("rejects unknown job types, roles and fields", () => {
    expect(jobInputSchema.safeParse({ ...job, type: "freelance" }).success).toBe(false);
    expect(jobInputSchema.safeParse({ ...job, rolePreset: "ceo" }).success).toBe(false);
    expect(jobInputSchema.safeParse({ ...job, organizationId: "other" }).success).toBe(false);
  });

  it("accepts GitHub usernames as @name or profile links", () => {
    for (const input of ["priya-dev", "@priya-dev", "https://github.com/priya-dev", "github.com/priya-dev/", "https://www.github.com/priya-dev?tab=repositories"]) {
      expect(candidateInputSchema.parse({ name: "Priya", githubUsername: input }).githubUsername).toBe("priya-dev");
    }
    expect(candidateInputSchema.parse({ name: "Priya", githubUsername: "" }).githubUsername).toBeNull();
    expect(candidateInputSchema.safeParse({ name: "Priya", githubUsername: "not a user!" }).success).toBe(false);
  });

  it("validates email and graduation year, and trims", () => {
    expect(candidateInputSchema.parse({ name: " Priya ", email: "", graduationYear: "2027" })).toMatchObject({ name: "Priya", email: null, graduationYear: 2027 });
    expect(candidateInputSchema.safeParse({ name: "Priya", email: "nope" }).success).toBe(false);
    expect(candidateInputSchema.safeParse({ name: "Priya", graduationYear: "27" }).success).toBe(false);
    expect(candidateInputSchema.safeParse({ name: "Priya", graduationYear: 2027.5 }).success).toBe(false);
    expect(candidateInputSchema.safeParse({ name: "   " }).success).toBe(false);
  });

  it("can't smuggle workspace fields into a candidate", () => {
    expect(createCandidateRequestSchema.safeParse({ name: "Priya", organizationId: "other" }).success).toBe(false);
    expect(createCandidateRequestSchema.safeParse({ name: "Priya", githubKey: "x" }).success).toBe(false);
  });

  it("bounds moves, notes and imports", () => {
    expect(moveApplicationRequestSchema.safeParse({ stage: "offer" }).success).toBe(true);
    expect(moveApplicationRequestSchema.safeParse({ stage: "fired" }).success).toBe(false);
    expect(moveApplicationRequestSchema.safeParse({ stage: "offer", index: -1 }).success).toBe(false);
    expect(moveApplicationRequestSchema.parse({ stage: "rejected", rejectionReason: "  " }).rejectionReason).toBeNull();
    expect(noteRequestSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(importRequestSchema.safeParse({ usernames: [] }).success).toBe(false);
    expect(importRequestSchema.safeParse({ usernames: Array.from({ length: 11 }, (_, i) => `user${i}`) }).success).toBe(false);
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-10-22T12:00:00Z");
  it.each([
    [new Date("2026-10-22T11:59:30Z"), "just now"],
    [new Date("2026-10-22T11:55:00Z"), "5 minutes ago"],
    [new Date("2026-10-22T09:00:00Z"), "3 hours ago"],
    [new Date("2026-10-21T12:00:00Z"), "yesterday"],
    [new Date("2026-10-08T12:00:00Z"), "2 weeks ago"],
  ])("%s → %s", (date, expected) => {
    expect(timeAgo(date, now)).toBe(expected);
  });
});

import { describe, expect, it } from "vitest";
import { createInviteRequestSchema, inviteTokenSchema, workspaceNameSchema, workspaceSlugSchema } from "@/lib/hire-schemas";
import { canChangeRole, canLeave, canRemoveMember, hasRole, invitableRoles, keepsAnOwner, slugify, WORKSPACE_SLUG_MAX, WORKSPACE_SLUG_PATTERN } from "@/lib/workspace-rules";

describe("slugify", () => {
  it.each([
    ["Acme Hiring", "acme-hiring"],
    ["  Acme   Hiring (India)  ", "acme-hiring-india"],
    ["Café Zürich", "cafe-zurich"],
    ["IIT—Madras / 2026 Drive", "iit-madras-2026-drive"],
    ["***", "workspace"],
    ["日本語", "workspace"],
  ])("%j → %s", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it("caps the length and never ends with a hyphen", () => {
    const slug = slugify(`${"a".repeat(WORKSPACE_SLUG_MAX - 1)} b`);
    expect(slug.length).toBeLessThanOrEqual(WORKSPACE_SLUG_MAX);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("always produces a valid slug", () => {
    for (const name of ["A", "Acme Hiring", "-x-", "Ünïcödé Team", "x".repeat(200), "a - b"]) {
      expect(slugify(name)).toMatch(WORKSPACE_SLUG_PATTERN);
    }
  });
});

describe("roles", () => {
  it("ranks owner > admin > member", () => {
    expect(hasRole("owner", "admin")).toBe(true);
    expect(hasRole("admin", "admin")).toBe(true);
    expect(hasRole("member", "admin")).toBe(false);
    expect(hasRole("admin", "owner")).toBe(false);
  });

  it("never lets anyone invite an owner, and admins invite members only", () => {
    expect(invitableRoles("owner")).toEqual(["admin", "member"]);
    expect(invitableRoles("admin")).toEqual(["member"]);
    expect(invitableRoles("member")).toEqual([]);
  });

  it("lets only owners change roles, never their own", () => {
    expect(canChangeRole("owner", { isSelf: false })).toBe(true);
    expect(canChangeRole("owner", { isSelf: true })).toBe(false);
    expect(canChangeRole("admin", { isSelf: false })).toBe(false);
    expect(canChangeRole("member", { isSelf: false })).toBe(false);
  });

  it("lets admins remove members but not admins or owners", () => {
    expect(canRemoveMember("owner", "owner")).toBe(true);
    expect(canRemoveMember("owner", "admin")).toBe(true);
    expect(canRemoveMember("admin", "member")).toBe(true);
    expect(canRemoveMember("admin", "admin")).toBe(false);
    expect(canRemoveMember("admin", "owner")).toBe(false);
    expect(canRemoveMember("member", "member")).toBe(false);
  });

  it("always keeps an owner", () => {
    expect(canLeave("owner", 1)).toBe(false);
    expect(canLeave("owner", 2)).toBe(true);
    expect(canLeave("member", 1)).toBe(true);
    expect(keepsAnOwner("owner", "admin", 1)).toBe(false);
    expect(keepsAnOwner("owner", "admin", 2)).toBe(true);
    expect(keepsAnOwner("member", "admin", 1)).toBe(true);
  });
});

describe("hire schemas", () => {
  it("trims and bounds workspace names", () => {
    expect(workspaceNameSchema.parse("  Acme  ")).toBe("Acme");
    expect(workspaceNameSchema.safeParse(" a ").success).toBe(false);
    expect(workspaceNameSchema.safeParse("x".repeat(61)).success).toBe(false);
  });

  it.each(["acme", "acme-hiring", "a1", "x"])("accepts slug %s", (slug) => {
    expect(workspaceSlugSchema.safeParse(slug).success).toBe(true);
  });

  it.each(["", "-acme", "acme-", "Acme", "acme_hiring", "../x", "a b"])("rejects slug %j", (slug) => {
    expect(workspaceSlugSchema.safeParse(slug).success).toBe(false);
  });

  it("can't create an owner invite", () => {
    expect(createInviteRequestSchema.safeParse({ role: "owner" }).success).toBe(false);
    expect(createInviteRequestSchema.safeParse({ role: "member" }).success).toBe(true);
    expect(createInviteRequestSchema.safeParse({ role: "member", extra: 1 }).success).toBe(false);
  });

  it("only accepts token-shaped invite tokens", () => {
    expect(inviteTokenSchema.safeParse("A".repeat(43)).success).toBe(true);
    expect(inviteTokenSchema.safeParse("A".repeat(42)).success).toBe(false);
    expect(inviteTokenSchema.safeParse(`${"A".repeat(42)}/`).success).toBe(false);
  });
});

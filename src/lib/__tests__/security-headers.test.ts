import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "../security-headers";

const directive = (policy: string, name: string) => policy.split("; ").find((part) => part.startsWith(`${name} `));

describe("security headers", () => {
  const policy = contentSecurityPolicy();

  it("lets nobody frame the site", () => {
    expect(directive(policy, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(securityHeaders()).toContainEqual({ key: "X-Frame-Options", value: "DENY" });
  });

  it("keeps scripts, requests and forms on this origin in production", () => {
    expect(directive(policy, "script-src")).toBe("script-src 'self' 'unsafe-inline'");
    expect(directive(policy, "connect-src")).toBe("connect-src 'self'");
    expect(directive(policy, "form-action")).toBe("form-action 'self'");
    expect(directive(policy, "object-src")).toBe("object-src 'none'");
    expect(policy).not.toMatch(/unsafe-eval|vercel|\*/);
  });

  it("allows eval only in development and Vercel's toolbar only on previews", () => {
    expect(directive(contentSecurityPolicy({ dev: true }), "script-src")).toContain("'unsafe-eval'");
    const preview = contentSecurityPolicy({ preview: true });
    expect(directive(preview, "script-src")).toContain("https://vercel.live");
    expect(preview).not.toContain("unsafe-eval");
  });

  it("leaves the microphone to the mock interview and turns the camera off", () => {
    const value = securityHeaders().find((header) => header.key === "Permissions-Policy")?.value;
    expect(value).toContain("microphone=(self)");
    expect(value).toContain("camera=()");
  });
});

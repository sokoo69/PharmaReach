import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

describe("security headers", () => {
  it("go out with every path", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*" || r.source === "/(.*)");
    const names = all!.headers.map((h) => h.key);
    expect(names).toEqual(expect.arrayContaining(securityHeaders(false).map((h) => h.key)));
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("allow no foreign scripts, frames or plugins", () => {
    const csp = contentSecurityPolicy(false);
    expect(csp).toContain("script-src 'self' 'unsafe-inline';");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).not.toMatch(/unsafe-eval|\*|ws:/);
  });

  it("leave the position and the camera to this site only", () => {
    const policy = securityHeaders(false).find((h) => h.key === "Permissions-Policy")!.value;
    expect(policy).toContain("geolocation=(self)");
    expect(policy).toContain("camera=(self)");
    expect(policy).toContain("microphone=()");
  });
});

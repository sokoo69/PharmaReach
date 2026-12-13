import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIpFrom } from "./request-meta";

const ip = (h: Record<string, string>) => clientIpFrom(new Headers(h));
afterEach(() => vi.unstubAllEnvs());

describe("client address", () => {
  it("is the one our proxy saw, not the one the visitor typed", () => {
    expect(ip({ "x-forwarded-for": "1.1.1.1, 203.0.113.7" })).toBe("203.0.113.7");
    expect(ip({ "x-forwarded-for": "203.0.113.7" })).toBe("203.0.113.7");
  });

  it("skips our own proxies when there are several", () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "2");
    expect(ip({ "x-forwarded-for": "1.1.1.1, 203.0.113.7, 10.0.0.2" })).toBe("203.0.113.7");
    expect(ip({ "x-forwarded-for": "10.0.0.2" })).toBe("10.0.0.2");
  });

  it("falls back when there is no proxy or the setting is wrong", () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "none");
    expect(ip({ "x-forwarded-for": "1.1.1.1, 203.0.113.7" })).toBe("203.0.113.7");
    expect(ip({ "x-real-ip": "203.0.113.9" })).toBe("203.0.113.9");
    expect(ip({})).toBe("unknown");
  });
});

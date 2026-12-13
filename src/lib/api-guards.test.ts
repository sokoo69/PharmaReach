import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as guards from "./api-guards";

const consume = vi.hoisted(() => vi.fn());
vi.mock("./rate-limit", () => ({ consume }));

const details = (e: unknown) => (e as { details?: Record<string, unknown> }).details;
const codeOf = (fn: () => unknown) => {
  try {
    fn();
    return "ok";
  } catch (e) {
    return (e as { code: string }).code;
  }
};

describe("rate limits", () => {
  beforeEach(() => consume.mockReset());
  afterEach(() => vi.useRealTimers());

  it.each([
    ["GET", "/api/v1/exports/orders", "heavy"],
    ["GET", "/api/v1/exports/report.call-average", "heavy"],
    ["GET", "/api/v1/exports/jobs", "read"],
    ["GET", "/api/v1/exports/jobs/abc/download", "read"],
    ["POST", "/api/v1/imports", "heavy"],
    ["POST", "/api/v1/imports/abc/confirm", "write"],
    ["POST", "/api/v1/incentives/calculate", "heavy"],
    ["GET", "/api/v1/orders", "read"],
    ["DELETE", "/api/v1/users/abc", "write"],
  ])("%s %s is %s", (method, path, kind) => {
    expect(guards.rateClassOf(method, path)).toBe(kind);
  });

  it("counts per user and per kind, and says when to try again", async () => {
    consume.mockResolvedValue({ allowed: true, remaining: 1, retryAfterSec: 0 });
    await guards.enforceApiLimit("u1", "POST", "/api/v1/orders");
    expect(consume).toHaveBeenCalledWith("api:write:u1", 120, 60);

    consume.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSec: 42 });
    const err = await guards.enforceApiLimit("u1", "POST", "/api/v1/orders").catch((e) => e);
    expect(err).toMatchObject({ code: "RATE_LIMITED" });
    expect(details(err)).toEqual({ retryAfterSec: 42 });
  });

  it("lets field work go on when the counter is down, without waiting for it each time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers();
    consume.mockReturnValue(new Promise(() => {}));
    const first = guards.enforceApiLimit("u1", "GET", "/api/v1/orders");
    await vi.advanceTimersByTimeAsync(300);
    await expect(first).resolves.toBeUndefined();

    consume.mockClear();
    await guards.enforceApiLimit("u1", "GET", "/api/v1/orders");
    expect(consume).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(30_000);
    consume.mockResolvedValue({ allowed: true, remaining: 1, retryAfterSec: 0 });
    await guards.enforceApiLimit("u1", "GET", "/api/v1/orders");
    expect(consume).toHaveBeenCalledOnce();
  });
});

describe("requests from other sites", () => {
  const from = (method: string, site?: string) => ({
    method,
    headers: new Headers(site ? { "sec-fetch-site": site } : {}),
  });
  it("refuses writes another site started", () => {
    expect(codeOf(() => guards.assertSameSite(from("POST", "cross-site")))).toBe("FORBIDDEN");
    expect(codeOf(() => guards.assertSameSite(from("POST", "same-origin")))).toBe("ok");
    expect(codeOf(() => guards.assertSameSite(from("POST")))).toBe("ok");
    expect(codeOf(() => guards.assertSameSite(from("GET", "cross-site")))).toBe("ok");
  });
});

describe("input", () => {
  const post = (body: string, headers?: Record<string, string>) =>
    new Request("http://x", { method: "POST", body, headers });

  it("refuses NUL characters in ids and filters", () => {
    const clean = new URLSearchParams({ q: "ok" });
    expect(codeOf(() => guards.assertCleanUrl({ id: "a" }, clean))).toBe("ok");
    expect(codeOf(() => guards.assertCleanUrl({ id: "a\0" }, clean))).toBe("VALIDATION");
    const dirty = new URLSearchParams("q=%00");
    expect(codeOf(() => guards.assertCleanUrl({}, dirty))).toBe("VALIDATION");
  });

  it("drops NUL characters from JSON text", async () => {
    expect(await guards.readJsonBody(post('{"a":"x\\u0000y","b":[1]}'))).toEqual({
      a: "xy",
      b: [1],
    });
  });

  it("refuses bodies over the limit, whatever the length header says", async () => {
    const big = JSON.stringify({ a: "x".repeat(200) });
    const reason = (p: Promise<unknown>) =>
      p.then(
        () => "ok",
        (e) => details(e)?.reason,
      );
    expect(await reason(guards.readJsonBody(post(big), 100))).toBe("body_too_large");
    const lying = post(big, { "content-length": "5" });
    expect(await reason(guards.readJsonBody(lying, 100))).toBe("body_too_large");
    expect(await reason(guards.readJsonBody(post("{}"), 100))).toBe("ok");
  });

  it("answers broken JSON with a validation error", async () => {
    await expect(guards.readJsonBody(post("{"))).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

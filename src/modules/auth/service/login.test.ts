/** Guessing a second-factor code: both the one sign-in and the person have a limit. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { beginLogin, completeTwoFactorLogin } from "./login";

const h = vi.hoisted(() => ({
  store: new Map<string, string>(),
  jar: new Map<string, string>(),
  verify: vi.fn<(userId: string, code: string) => Promise<string | null>>(),
}));

vi.mock("next-auth", () => ({ AuthError: Error, CredentialsSignin: Error }));
vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: (k: string) => (h.jar.has(k) ? { value: h.jar.get(k) } : undefined),
      set: (k: string, v: string) => h.jar.set(k, v),
      delete: (k: string) => h.jar.delete(k),
    }),
}));
vi.mock("@/lib/redis", () => {
  const incr = (key: string) => {
    const n = Number(h.store.get(key) ?? 0) + 1;
    h.store.set(key, String(n));
    return n;
  };
  return {
    getRedis: () => ({
      get: (k: string) => Promise.resolve(h.store.get(k) ?? null),
      set: (k: string, v: string) => Promise.resolve(h.store.set(k, v)),
      del: (...keys: string[]) => Promise.resolve(keys.forEach((k) => h.store.delete(k))),
      incr: (k: string) => Promise.resolve(incr(k)),
      expire: () => Promise.resolve(1),
      eval: (_s: string, _n: number, key: string) => Promise.resolve([incr(key), 60]),
    }),
  };
});
vi.mock("@/lib/crypto", () => ({ hmac: (s: string) => s }));
vi.mock("@/lib/db", () => ({ unscopedDb: { user: { update: () => Promise.resolve() } } }));
vi.mock("@/lib/audit", () => ({ audit: () => Promise.resolve() }));
vi.mock("@/lib/request-meta", () => ({
  getRequestMeta: () => Promise.resolve({ ip: "x", userAgent: null }),
}));
vi.mock("@/modules/devices/login", () => ({}));
vi.mock("./two-factor", () => ({ verifySecondFactor: h.verify }));
vi.mock("./access", () => ({
  loadUserAccess: (userId: string) =>
    Promise.resolve({
      claims: { userId, tenantId: null, roleIds: [], permissions: [], isSuperAdmin: true },
      profile: { name: "Admin", email: null },
      twoFactorEnabled: true,
    }),
}));

const guess = (code: string) =>
  completeTwoFactorLogin(code).then(
    () => "ok",
    (e: Error) => e.constructor.name,
  );

beforeEach(() => {
  h.store.clear();
  h.jar.clear();
  h.verify.mockReset();
  h.verify.mockImplementation((_id, code) => Promise.resolve(code === "right" ? "totp" : null));
});

describe("second factor", () => {
  it("ends one sign-in after five wrong codes", async () => {
    await beginLogin("u1", "password");
    for (let i = 0; i < 5; i++) expect(await guess("wrong")).toBe("InvalidCredentials");
    expect(await guess("right")).toBe("RateLimited");
    expect(await guess("right")).toBe("TwoFactorExpired");
  });

  it("signing in again does not buy more guesses", async () => {
    for (let round = 0; round < 2; round++) {
      await beginLogin("u1", "password");
      for (let i = 0; i < 5; i++) expect(await guess("wrong")).toBe("InvalidCredentials");
    }
    await beginLogin("u1", "password");
    expect(await guess("right")).toBe("RateLimited");
    expect(h.verify).toHaveBeenCalledTimes(10);

    // Someone else is not affected.
    await beginLogin("u2", "password");
    expect(await guess("right")).toBe("ok");
  });

  it("a right code starts the count again", async () => {
    for (let round = 0; round < 4; round++) {
      await beginLogin("u1", "password");
      for (let i = 0; i < 4; i++) expect(await guess("wrong")).toBe("InvalidCredentials");
      expect(await guess("right")).toBe("ok");
    }
  });
});

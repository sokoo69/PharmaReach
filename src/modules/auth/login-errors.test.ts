import { describe, expect, it, vi } from "vitest";
import { DEFAULT_REDIRECT, safeRedirect } from "./login-errors";

vi.mock("next-auth", () => ({ AuthError: Error, CredentialsSignin: Error }));

describe("where sign-in sends people", () => {
  it.each(["/dashboard", "/m/visit?id=1", "/orders/abc"])("keeps %s", (to) => {
    expect(safeRedirect(to)).toBe(to);
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "javascript:alert(1)",
    "/login?next=/login",
    "",
    null,
    ["/a"],
  ])("never follows %j", (to) => {
    expect(safeRedirect(to)).toBe(DEFAULT_REDIRECT);
  });
});

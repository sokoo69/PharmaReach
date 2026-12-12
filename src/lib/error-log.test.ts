import { describe, expect, it } from "vitest";
import { describeError } from "./error-log";

describe("describeError", () => {
  it("keeps the last line with name and code", () => {
    const err = Object.assign(new Error("\nInvalid call:\n\nColumn missing"), { code: "P2022" });
    expect(describeError(err)).toBe("Error P2022: Column missing");
  });

  it("hides email addresses and phone numbers, and cuts long text", () => {
    expect(describeError(new Error("no user rahim@example.com or +8801712345678"))).toBe(
      "Error: no user [email] or [number]",
    );
    expect(describeError(new Error("x".repeat(500)))).toHaveLength(200);
    expect(describeError("text")).toBe("Unknown error");
  });
});

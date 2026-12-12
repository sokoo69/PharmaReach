import { expect, it } from "vitest";
import { toLatinDigits, toNumberText } from "./digits";

it("turns Bangla digits into 0-9 and leaves the rest", () => {
  expect(toLatinDigits("০১৭১২-৩৪৫৬৭৮")).toBe("01712-345678");
  expect(toLatinDigits("রোড ৯")).toBe("রোড 9");
});

it("keeps only what can be a number", () => {
  expect(toNumberText("১২৫০.৫০")).toBe("1250.50");
  expect(toNumberText("-৫")).toBe("-5");
  expect(toNumberText("5-5abc")).toBe("55");
  expect(Number.isNaN(Number(toNumberText("1.2.3")))).toBe(false);
});

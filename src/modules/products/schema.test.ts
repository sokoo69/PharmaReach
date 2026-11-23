import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { productInputSchema } from "./schema";

const base = { code: "nap-500", name: "Napa 500", price: "1.20" };

describe("product input", () => {
  it("normalizes code and keeps price as a decimal string", () => {
    const out = productInputSchema.parse({ ...base, price: 12.5, literatureUrl: "" });
    expect(out).toMatchObject({
      code: "NAP-500",
      price: "12.5",
      isFocus: false,
      literatureUrl: null,
    });
  });

  it.each(["0", "-1", "1.234", "abc", "", "12345678901"])("rejects price %j", (price) => {
    expect(productInputSchema.safeParse({ ...base, price }).success).toBe(false);
  });

  it("accepts only http(s) literature links", () => {
    expect(
      productInputSchema.safeParse({ ...base, literatureUrl: "https://x.com/a.pdf" }).success,
    ).toBe(true);
    expect(
      productInputSchema.safeParse({ ...base, literatureUrl: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(
      productInputSchema.safeParse({ ...base, literatureUrl: "ftp://x.com/a.pdf" }).success,
    ).toBe(false);
  });
});

describe("toCsv", () => {
  it("quotes separators and neutralizes formulas", () => {
    const csv = toCsv([["a,b", 'say "hi"', "=HYPERLINK(1)", "-5", "plain"]]);
    expect(csv).toBe('﻿"a,b","say ""hi""",\'=HYPERLINK(1),\'-5,plain');
  });
});

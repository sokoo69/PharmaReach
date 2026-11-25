import { describe, expect, it } from "vitest";
import { dhakaStamp } from "./components/photo";
import { MAX_REPORT_PRODUCTS, reportSchema } from "./schema";

describe("reportSchema", () => {
  it("defaults to detailed and accepts empty optional fields", () => {
    const out = reportSchema.parse({ products: [{ productId: "p1" }], notes: "" });
    expect(out.products[0]).toMatchObject({ productId: "p1", detailed: true });
  });

  it("rejects duplicates, unknown responses and too many products", () => {
    expect(
      reportSchema.safeParse({ products: [{ productId: "p1" }, { productId: "p1" }] }).success,
    ).toBe(false);
    expect(
      reportSchema.safeParse({ products: [{ productId: "p1", response: "MAYBE" }] }).success,
    ).toBe(false);
    const many = Array.from({ length: MAX_REPORT_PRODUCTS + 1 }, (_, i) => ({
      productId: `p${i}`,
    }));
    expect(reportSchema.safeParse({ products: many }).success).toBe(false);
  });

  it("caps notes and feedback length", () => {
    expect(reportSchema.safeParse({ products: [], notes: "x".repeat(2001) }).success).toBe(false);
    expect(
      reportSchema.safeParse({ products: [{ productId: "p1", feedback: "y".repeat(501) }] })
        .success,
    ).toBe(false);
  });
});

describe("dhakaStamp", () => {
  it("prints Dhaka wall time (UTC+6), even across the UTC date line", () => {
    expect(dhakaStamp(new Date("2026-11-25T19:30:00Z"))).toBe("2026-11-26 01:30 +06");
  });
});

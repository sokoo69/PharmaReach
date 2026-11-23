import { describe, expect, it } from "vitest";
import { pharmacyInputSchema } from "./schema";

const base = { name: "Lazz Pharma", lat: 23.7516, lng: 90.3906, territoryId: "t1" };

describe("pharmacy input", () => {
  it("normalizes phone, blanks and leaves credit terms unset by default", () => {
    const out = pharmacyInputSchema.parse({ ...base, phone: "01712-345678", ownerName: "" });
    expect(out).toMatchObject({ phone: "+8801712345678", ownerName: null, address: "" });
    expect(out.creditLimit).toBeUndefined();
    expect(out.status).toBeUndefined();
  });

  it("never accepts dueAmount from the form", () => {
    expect(pharmacyInputSchema.parse({ ...base, dueAmount: "0" })).not.toHaveProperty("dueAmount");
  });

  it.each(["0", "50000", "50000.5", 25000])("accepts credit limit %j", (creditLimit) => {
    expect(pharmacyInputSchema.safeParse({ ...base, creditLimit }).success).toBe(true);
  });

  it.each(["-1", "1.234", "abc", "", "1234567890123"])("rejects credit limit %j", (creditLimit) => {
    expect(pharmacyInputSchema.safeParse({ ...base, creditLimit }).success).toBe(false);
  });

  it("rejects pins outside Bangladesh, bad phones and unknown statuses", () => {
    expect(pharmacyInputSchema.safeParse({ ...base, lat: 28.6, lng: 77.2 }).success).toBe(false);
    expect(pharmacyInputSchema.safeParse({ ...base, phone: "12345" }).success).toBe(false);
    expect(pharmacyInputSchema.safeParse({ ...base, status: "CLOSED" }).success).toBe(false);
  });
});

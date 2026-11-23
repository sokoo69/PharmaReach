import { describe, expect, it } from "vitest";
import { doctorInputSchema } from "./schema";

const chamber = {
  name: "Popular Diagnostic",
  lat: 23.7465,
  lng: 90.3762,
  hours: [{ days: ["MON", "SAT"], from: "17:00", to: "21:00" }],
};
const base = {
  name: "Dr. Rahim",
  specialty: "Medicine",
  degree: "MBBS, FCPS",
  doctorClass: "A",
  territoryId: "t1",
  chambers: [chamber],
};

describe("doctor input", () => {
  it("accepts a valid doctor and orders days Saturday-first", () => {
    const out = doctorInputSchema.parse({ ...base, birthday: "" });
    expect(out.birthday).toBeNull();
    expect(out.chambers[0].hours[0].days).toEqual(["SAT", "MON"]);
  });

  it("requires 1 to 5 chambers", () => {
    expect(doctorInputSchema.safeParse({ ...base, chambers: [] }).success).toBe(false);
    const six = Array.from({ length: 6 }, () => chamber);
    expect(doctorInputSchema.safeParse({ ...base, chambers: six }).success).toBe(false);
  });

  it.each([
    ["outside Bangladesh", { lat: 51.5, lng: -0.12 }],
    ["swapped lat/lng", { lat: 90.3762, lng: 23.7465 }],
    ["no pin", { lat: Number.NaN, lng: Number.NaN }],
  ])("rejects a chamber pin %s", (_label, pin) => {
    expect(
      doctorInputSchema.safeParse({ ...base, chambers: [{ ...chamber, ...pin }] }).success,
    ).toBe(false);
  });

  it("rejects visiting hours with no days or end before start", () => {
    for (const slot of [
      { days: [], from: "17:00", to: "21:00" },
      { days: ["SUN"], from: "21:00", to: "17:00" },
      { days: ["SUN"], from: "25:00", to: "26:00" },
    ]) {
      expect(
        doctorInputSchema.safeParse({ ...base, chambers: [{ ...chamber, hours: [slot] }] }).success,
      ).toBe(false);
    }
  });

  it("rejects an unknown class and invalid dates", () => {
    expect(doctorInputSchema.safeParse({ ...base, doctorClass: "D" }).success).toBe(false);
    expect(doctorInputSchema.safeParse({ ...base, birthday: "1980-02-30" }).success).toBe(false);
  });
});

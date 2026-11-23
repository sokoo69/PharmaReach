import { describe, expect, it } from "vitest";
import { companySettingsSchema, DEFAULT_SETTINGS, parseStoredSettings } from "./schema";

describe("company settings", () => {
  it("fills every default for an empty stored object", () => {
    expect(parseStoredSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(parseStoredSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps valid stored fields and replaces only the invalid ones", () => {
    const stored = { gpsRadiusM: 250, photoProofRequired: "yes", visitsPerMonth: { A: 6, B: -1 } };
    expect(parseStoredSettings(stored)).toEqual({
      ...DEFAULT_SETTINGS,
      gpsRadiusM: 250,
      visitsPerMonth: { A: 6, B: DEFAULT_SETTINGS.visitsPerMonth.B, C: 1 },
    });
  });

  it("drops unknown stored keys", () => {
    expect(parseStoredSettings({ legacy: true })).not.toHaveProperty("legacy");
  });

  it("rejects out-of-range, fractional and unknown input on write", () => {
    const ok = companySettingsSchema.safeParse(DEFAULT_SETTINGS);
    expect(ok.success).toBe(true);
    for (const bad of [
      { ...DEFAULT_SETTINGS, gpsRadiusM: 5 },
      { ...DEFAULT_SETTINGS, gpsRadiusM: 100.5 },
      { ...DEFAULT_SETTINGS, visitsPerMonth: { A: 40, B: 2, C: 1 } },
      { ...DEFAULT_SETTINGS, sampleLimitPerDoctorPerMonth: -1 },
      { ...DEFAULT_SETTINGS, extra: 1 },
    ]) {
      expect(companySettingsSchema.safeParse(bad).success).toBe(false);
    }
  });
});

import { describe, expect, it } from "vitest";
import { decideLogin, deviceLabel, isDeviceBound } from "./rules";

describe("decideLogin", () => {
  it("lets the active device in and keeps locked ones out", () => {
    expect(decideLogin("ACTIVE", [])).toBe("allow");
    expect(decideLogin("LOCKED", [])).toBe("locked");
    expect(decideLogin("PENDING", ["ACTIVE"])).toBe("wait");
  });
  it("activates the first device without approval", () => {
    expect(decideLogin(null, [])).toBe("activate");
    expect(decideLogin(null, ["RETIRED"])).toBe("activate");
  });
  it("asks for approval when another device is active or was locked", () => {
    expect(decideLogin(null, ["ACTIVE"])).toBe("request");
    expect(decideLogin(null, ["LOCKED"])).toBe("request");
    expect(decideLogin("RETIRED", ["ACTIVE"])).toBe("request");
  });
});

describe("isDeviceBound", () => {
  it("binds field users only", () => {
    expect(isDeviceBound({ permissions: ["dcr:create"], isSuperAdmin: false })).toBe(true);
    expect(isDeviceBound({ permissions: ["dcr:read"], isSuperAdmin: false })).toBe(false);
    expect(isDeviceBound({ permissions: ["dcr:create"], isSuperAdmin: true })).toBe(false);
  });
});

describe("deviceLabel", () => {
  it("names common phones", () => {
    expect(
      deviceLabel(
        "Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
      ),
    ).toEqual({ os: "Android", browser: "Chrome" });
    expect(
      deviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      ),
    ).toEqual({ os: "iOS", browser: "Safari" });
    expect(deviceLabel(null)).toEqual({ os: "", browser: "" });
  });
});

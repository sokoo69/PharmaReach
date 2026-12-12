import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions";
import { endIfExpired, impersonate, isReadRequest, READ_ONLY_PERMISSIONS } from "./claims";

const own = {
  userId: "su",
  tenantId: null as string | null,
  roleIds: [] as string[],
  permissions: [] as string[],
  isSuperAdmin: true,
  loadedAt: 5,
  impersonation: null,
};
const view = { id: "i1", tenantId: "t1", tenantName: "Acme", expiresAt: 1000 };

describe("impersonation claims", () => {
  it("grants reading only, and nothing that records or changes", () => {
    const allowed = new Set<string>(READ_ONLY_PERMISSIONS);
    const writes = PERMISSIONS.filter((p) => !p.endsWith(":read") && p !== "org:national");
    expect(writes.filter((p) => allowed.has(p))).toEqual([]);
    expect(allowed.has("notification:read")).toBe(false);
    expect(allowed.has("doctor:read")).toBe(true);
  });

  it("keeps the admin's identity but closes the platform panel", () => {
    expect(impersonate(own, view)).toMatchObject({
      userId: "su",
      tenantId: "t1",
      isSuperAdmin: false,
      impersonation: view,
    });
  });

  it("ends at the time limit and forces a fresh check", () => {
    const token = impersonate(own, view);
    expect(endIfExpired(token, 999)).toBe(token);
    expect(endIfExpired(token, 1000)).toMatchObject({
      tenantId: null,
      permissions: [],
      isSuperAdmin: true,
      loadedAt: 0,
      impersonation: null,
    });
    expect(endIfExpired(own, 5000)).toBe(own);
  });

  it("treats only GET and HEAD as reading", () => {
    expect(["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"].filter(isReadRequest)).toEqual([
      "GET",
      "HEAD",
    ]);
  });
});

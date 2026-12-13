import { describe, expect, it } from "vitest";
import { auditQuerySchema } from "@/modules/audit/schema";
import { dcrListQuerySchema } from "@/modules/dcr/schema";
import { orderListQuerySchema } from "@/modules/orders/schema";
import { riskListQuerySchema } from "@/modules/visit-risk/schema";
import { listQuerySchema, queryFlag } from "./pagination";

const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) =>
  s.safeParse(v).success;

describe("list filters", () => {
  it.each([
    ["list", listQuerySchema],
    ["orders", orderListQuerySchema],
    ["visits", dcrListQuerySchema],
    ["visit risks", riskListQuerySchema],
    ["audit", auditQuerySchema],
  ])("%s: page numbers the database cannot skip to are bad input", (_name, schema) => {
    expect(ok(schema, { page: "3" })).toBe(true);
    for (const page of ["0", "-1", "1.5", "99999999999999", "x"])
      expect([page, ok(schema, { page })]).toEqual([page, false]);
    expect(ok(schema, { pageSize: "101" })).toBe(false);
  });

  it.each([
    ["visits", dcrListQuerySchema],
    ["audit", auditQuerySchema],
  ])("%s: days that do not exist are bad input", (_name, schema) => {
    expect(ok(schema, { from: "2026-02-28" })).toBe(true);
    for (const from of ["2026-02-30", "2026-13-01", "yesterday"])
      expect([from, ok(schema, { from })]).toEqual([from, false]);
  });

  it("a flag reads the same from a URL and from stored filters", () => {
    expect([queryFlag.parse("true"), queryFlag.parse("false")]).toEqual([true, false]);
    expect([queryFlag.parse(true), queryFlag.parse(false)]).toEqual([true, false]);
    expect(ok(queryFlag, "yes")).toBe(false);
  });
});

import { describe, expect, it, vi } from "vitest";
import { EXPORTERS, EXPORT_KEYS } from "./registry";

vi.mock("@/lib/db", () => ({ db: {}, unscopedDb: {} }));

const raw = (key: string): Record<string, unknown> => ({
  ...(key.startsWith("report.") ? { from: "2026-01-01", to: "2026-01-31" } : {}),
  ...(key === "dcr" || key === "dcrs" ? { flagged: "true", valid: "false" } : {}),
  ...(/attendance|expense/.test(key) && !key.startsWith("report.") ? { month: "2026-01" } : {}),
  ...(key === "orders" ? { mine: "true" } : {}),
  ...(key === "pharmacies" ? { overLimit: "true" } : {}),
});

describe("export filters", () => {
  // A queued export stores its parsed filters as JSON and parses them again in the worker.
  it.each(EXPORT_KEYS)("%s: parsing stored filters changes nothing", (key) => {
    const { parse } = EXPORTERS[key];
    const first = JSON.parse(JSON.stringify(parse(raw(key)))) as Record<string, unknown>;
    expect(JSON.parse(JSON.stringify(parse(first)))).toEqual(first);
    const bare = JSON.parse(
      JSON.stringify(parse({ ...raw(key), mine: undefined, overLimit: undefined })),
    ) as Record<string, unknown>;
    expect(() => parse(bare)).not.toThrow();
  });
});

import { describe, expect, it } from "vitest";
import { wantedAlerts } from "./rules";

const today = "2026-12-07";
const line = (id: string, productId: string, expiry: string, qty: number, depotId = "d1") => ({
  id,
  depotId,
  productId,
  expiry,
  qty,
});

describe("wantedAlerts", () => {
  const opts = { today, lowStockUnits: 50, nearExpiryDays: 90 };
  it("flags low stock counting only in-date units, per depot", () => {
    const keys = wantedAlerts(
      [
        line("a", "p", "2027-12-01", 30),
        line("b", "p", "2026-12-01", 500), // expired: does not count as stock
        line("c", "p", "2027-12-01", 60, "d2"),
        line("d", "q", "2027-12-01", 0), // carried, none left
      ],
      opts,
    )
      .filter((a) => a.kind === "LOW_STOCK")
      .map((a) => [a.key, a.qty]);
    expect(keys).toEqual([
      ["LOW_STOCK:d1:p", 30],
      ["LOW_STOCK:d1:q", 0],
    ]);
  });
  it("flags near-expiry and expired batches that still hold stock", () => {
    const alerts = wantedAlerts(
      [
        line("near", "p", "2027-03-01", 100),
        line("edge", "p", "2027-03-07", 100), // exactly 90 days: near
        line("far", "p", "2027-03-08", 100),
        line("gone", "p", today, 5),
        line("empty", "p", "2026-12-20", 0),
      ],
      { ...opts, lowStockUnits: 0 },
    );
    expect(alerts.map((a) => [a.key, a.threshold])).toEqual([
      ["NEAR_EXPIRY:near", 84],
      ["NEAR_EXPIRY:edge", 90],
      ["EXPIRED:gone", 0],
    ]);
  });
});

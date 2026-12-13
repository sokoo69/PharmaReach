import { randomUUID } from "node:crypto";
import { approve, fix, id, note, type Attack } from "./attack";
import type { Ids } from "./company";

const check = (v: Ids, own: Ids, target: object) => ({
  ...fix(own),
  clientUuid: randomUUID(),
  ...target,
});

export const FIELD: Attack[] = [
  {
    route: "POST dcr/check-in",
    as: "MPO",
    what: "doctor",
    body: (v, own) => check(v, own, { doctorId: v.doctor }),
  },
  {
    route: "POST dcr/check-in",
    as: "MPO",
    what: "pharmacy",
    body: (v, own) => check(v, own, { pharmacyId: v.pharmacy }),
  },
  {
    route: "PUT dcr/[id]/report",
    as: "MPO",
    what: "visit",
    params: id("visit"),
    body: () => ({ products: [] }),
  },
  {
    route: "POST dcr/[id]/check-out",
    as: "MPO",
    what: "visit",
    params: id("visit"),
    body: (_v, own) => fix(own),
  },
  {
    route: "POST visit-risks/[id]/review",
    what: "visit",
    params: id("visitRisk"),
    body: () => ({ outcome: "FAKE", ...note }),
  },
  {
    route: "PUT tour-plans/my/[month]",
    what: "doctor",
    params: (_v, own) => ({ month: own.month }),
    body: (v, own) => ({ items: [{ date: own.today, doctorId: v.doctor }] }),
  },
  {
    route: "POST tour-plans/[id]/decision",
    as: "AREA_MANAGER",
    what: "plan",
    params: id("tourPlan"),
    body: () => approve,
  },
  {
    route: "POST samples/batches",
    what: "product",
    body: (v) => ({
      productId: v.product,
      batchNo: "TST-7",
      expiry: "2099-01-01",
      qtyReceived: 5,
    }),
  },
  {
    route: "PATCH samples/batches/[id]",
    what: "batch",
    params: id("batch"),
    body: () => ({ expiry: "2099-01-01", qtyReceived: 30_000 }),
  },
  {
    route: "POST samples/allocations",
    what: "MPO",
    body: (v, own) => ({ month: own.month, mpoId: v.mpo, batchId: own.batch, qty: 1 }),
  },
  {
    route: "POST samples/allocations",
    what: "batch",
    body: (v, own) => ({ month: own.month, mpoId: own.mpo, batchId: v.batch, qty: 1 }),
  },
  {
    route: "POST samples/counts/[id]/decision",
    as: "AREA_MANAGER",
    what: "count",
    params: id("sampleCount"),
    body: () => ({ ...approve, ...note }),
  },
  {
    route: "POST samples/alerts/[id]/resolve",
    what: "alert",
    params: id("sampleAlert"),
    body: () => note,
  },
];

export const OFFICE: Attack[] = [
  { route: "POST leave/[id]/decision", what: "leave", params: id("leave"), body: () => approve },
  { route: "POST leave/[id]/cancel", as: "MPO", what: "leave", params: id("leave"), last: true },
  {
    route: "POST expenses/[id]/decision",
    what: "claim",
    params: id("expense"),
    body: () => approve,
  },
  {
    route: "POST expenses/reimburse",
    what: "MPO",
    body: (v, own) => ({
      mpoId: v.mpo,
      month: own.today.slice(0, 7),
      paidOn: own.today,
      reference: "TEST",
    }),
  },
  {
    route: "POST incentives/policy/[id]/decision",
    what: "proposal",
    params: id("proposal"),
    body: () => approve,
  },
  {
    route: "POST incentives/policy/[id]/withdraw",
    what: "proposal",
    params: id("proposal"),
    last: true,
  },
  {
    route: "POST incentives/disputes/[id]/resolve",
    what: "dispute",
    params: id("dispute"),
    body: () => ({ decision: "RESOLVE", ...note }),
  },
  { route: "POST imports/[id]/confirm", what: "import", params: id("importJob") },
];

import { randomUUID } from "node:crypto";
import { id, ownId, type Attack } from "./attack";

const line = (productId: string) => ({
  productId,
  batchNo: "X-1",
  expiry: "2099-01-01",
  qty: 1,
  condition: "DAMAGED",
});
const order = (pharmacyId: string, productId: string) => ({
  clientUuid: randomUUID(),
  pharmacyId,
  items: [{ productId, qty: 1 }],
});
const target = (territoryId: string, productId: string | null) => ({
  type: "PRIMARY",
  year: 2099,
  territoryId,
  productId,
  annualValue: "1000",
});

const receive = (depotId: string, productId: string) => ({
  depotId,
  productId,
  batchNo: "TST-1",
  expiry: "2099-01-01",
  qty: 5,
});

export const TRADE: Attack[] = [
  { route: "POST inventory/receive", what: "depot", body: (v, o) => receive(v.depot, o.product) },
  { route: "POST inventory/receive", what: "product", body: (v, o) => receive(o.depot, v.product) },
  {
    route: "POST inventory/stock/[id]/adjust",
    what: "stock line",
    params: id("stockItem"),
    body: () => ({ delta: -1, reason: "DAMAGED" }),
  },
  {
    route: "POST orders",
    as: "MPO",
    what: "pharmacy",
    body: (v, own) => order(v.pharmacy, own.product),
  },
  {
    route: "POST orders",
    as: "MPO",
    what: "product",
    body: (v, own) => order(own.pharmacy, v.product),
  },
  {
    route: "POST orders/[id]/dispatch",
    what: "distributor",
    params: ownId("confirmedOrder"),
    body: (v) => ({ distributorId: v.distributor }),
  },
  {
    route: "POST orders/[id]/dispatch",
    what: "order",
    params: id("confirmedOrder"),
    body: () => ({}),
    last: true,
  },
  {
    route: "POST orders/[id]/approve",
    what: "order",
    params: id("pendingOrder"),
    body: () => ({}),
  },
  {
    route: "POST orders/[id]/reject",
    what: "order",
    params: id("pendingOrder"),
    body: () => ({ reason: "Not needed" }),
    last: true,
  },
  {
    route: "POST portal/orders/[id]/deliver",
    as: "DISTRIBUTOR",
    what: "order",
    params: id("dispatchedOrder"),
    body: () => ({ receivedBy: "Counter" }),
  },
  {
    route: "POST orders/[id]/deliver",
    what: "order",
    params: id("dispatchedOrder"),
    body: () => ({ receivedBy: "Counter" }),
    last: true,
  },
  {
    route: "POST payments",
    what: "pharmacy",
    body: (v, own) => ({
      pharmacyId: v.pharmacy,
      amount: "10",
      method: "CASH",
      receivedOn: own.today,
    }),
  },
  {
    route: "POST returns",
    as: "MPO",
    what: "pharmacy",
    body: (v, own) => ({ pharmacyId: v.pharmacy, lines: [line(own.product)] }),
  },
  {
    route: "POST returns",
    as: "MPO",
    what: "product",
    body: (v, own) => ({ pharmacyId: own.pharmacy, lines: [line(v.product)] }),
  },
  {
    route: "POST returns",
    as: "MPO",
    what: "order",
    body: (v, own) => ({
      pharmacyId: own.pharmacy,
      orderId: v.deliveredOrder,
      lines: [line(own.product)],
    }),
  },
  {
    route: "POST returns/[id]/approve",
    what: "claim",
    params: id("returnClaim"),
    body: () => ({}),
  },
  {
    route: "POST returns/[id]/reject",
    what: "claim",
    params: id("returnClaim"),
    body: () => ({ reason: "Not ours" }),
    last: true,
  },
  { route: "POST targets", what: "territory", body: (v) => target(v.territory, null) },
  { route: "POST targets", what: "product", body: (v, own) => target(own.territory, v.product) },
  {
    route: "PUT targets/[id]",
    what: "target",
    params: id("target"),
    body: () => ({ annualValue: "1", annualQty: null }),
  },
  { route: "DELETE targets/[id]", what: "target", params: id("target"), last: true },
  {
    route: "POST billing/stub",
    what: "payment",
    body: (v) => ({ reference: v.paymentRef, paid: true }),
  },
  // After the one above: it closes the payment.
  {
    route: "POST billing/payments/[reference]/confirm",
    what: "payment",
    params: (v) => ({ reference: v.paymentRef }),
  },
];

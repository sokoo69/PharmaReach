import type { Attack } from "./attack";
import { FIELD, OFFICE } from "./attacks-field";
import { MASTER_DATA, ORG_AND_PEOPLE } from "./attacks-master";
import { TRADE } from "./attacks-trade";

export const ATTACKS: Attack[] = [...ORG_AND_PEOPLE, ...MASTER_DATA, ...TRADE, ...FIELD, ...OFFICE];

/** Writes that take no id of another record (nothing to attack), or are tested on their own. */
export const NO_FOREIGN_ID = new Set([
  "POST billing/checkout",
  "POST depots",
  "POST expenses",
  "POST imports",
  "POST incentives/calculate",
  "POST incentives/disputes",
  "POST incentives/period/freeze",
  "POST incentives/period/payout",
  "POST incentives/period/reopen",
  "POST incentives/policy",
  "POST leave",
  "POST products",
  "POST roles",
  "POST stock-alerts/run",
  "POST tour-plans/my/[month]/submit",
  "POST tour-plans/my/[month]/withdraw",
  "PUT notifications/preferences",
  "PUT settings",
  // Own tests in isolation.int.test.ts
  "POST dcr/[id]/photo",
  "POST notifications/read",
  "POST samples/counts/mine",
  "POST sync",
]);

/**
 * Incentive and leaderboard rules. Pure, unit-tested in rules.test.ts. Money in whole paisa and
 * percentages in basis points (1% = 100), multiplied with BigInt so nothing goes through floats.
 *
 * The one rule: when achieved >= thresholdPct of target, the MPO earns ratePct of the sales above
 * that threshold amount. No target (0) = no incentive.
 */
import { fromPaisa, toPaisa } from "@/modules/orders/rules";

export type IncentiveRuleData = {
  basis: "PRIMARY" | "SECONDARY";
  /** Decimal strings, up to 2 decimals: "90", "2.5". */
  thresholdPct: string;
  ratePct: string;
};

export type IncentiveCalc = {
  eligible: boolean;
  /** thresholdPct × target. */
  thresholdAmount: string;
  /** achieved − thresholdAmount when eligible, else 0. */
  aboveThreshold: string;
  amount: string;
};

/** "12.5" (percent) → 1250 basis points. Same parsing as money (2 decimals). */
const bp = (pct: string) => BigInt(toPaisa(pct));
const big = (amount: string) => BigInt(toPaisa(amount));
const TEN_K = BigInt(10_000);
/** a × b / 10000, rounded half up (a, b >= 0). */
const mulBp = (a: bigint, b: bigint) => (a * b * BigInt(2) + TEN_K) / (TEN_K * BigInt(2));

export function computeIncentive(input: {
  target: string;
  achieved: string;
  rule: Pick<IncentiveRuleData, "thresholdPct" | "ratePct">;
}): IncentiveCalc {
  const target = big(input.target);
  const achieved = big(input.achieved);
  const threshold = mulBp(target, bp(input.rule.thresholdPct));
  const eligible = target > BigInt(0) && achieved >= threshold;
  const above = eligible ? achieved - threshold : BigInt(0);
  const amount = mulBp(above, bp(input.rule.ratePct));
  return {
    eligible,
    thresholdAmount: fromPaisa(Number(threshold)),
    aboveThreshold: fromPaisa(Number(above)),
    amount: fromPaisa(Number(amount)),
  };
}

export type Rankable = { pct: number | null; achieved: string; name: string };

/**
 * Leaderboard order: achievement % (no target last), then achieved value, then name. Equal % and
 * value share a rank (1, 2, 2, 4).
 */
export function rank<T extends Rankable>(rows: readonly T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => {
    if (a.pct === null || b.pct === null) {
      if (a.pct !== b.pct) return a.pct === null ? 1 : -1;
    } else if (a.pct !== b.pct) return b.pct - a.pct;
    const d = toPaisa(b.achieved) - toPaisa(a.achieved);
    return d !== 0 ? d : a.name.localeCompare(b.name);
  });
  return sorted.map((r, i) => {
    let first = i;
    while (
      first > 0 &&
      sorted[first - 1].pct === r.pct &&
      sorted[first - 1].achieved === r.achieved
    )
      first--;
    return { ...r, rank: first + 1 };
  });
}

export type FreezeCheck =
  | { ok: true }
  | { ok: false; reason: "month_not_over" | "not_calculated" | "open_disputes" | "already_frozen" };

/**
 * A month can be frozen once it is over, has been calculated, and has no open disputes. Frozen
 * months take no calculation and no new disputes until reopened (incentive:approve, with reason).
 */
export function checkFreeze(input: {
  month: string;
  currentMonth: string;
  status: "OPEN" | "FROZEN";
  runs: number;
  openDisputes: number;
}): FreezeCheck {
  if (input.status === "FROZEN") return { ok: false, reason: "already_frozen" };
  if (input.month >= input.currentMonth) return { ok: false, reason: "month_not_over" };
  if (input.runs === 0) return { ok: false, reason: "not_calculated" };
  if (input.openDisputes > 0) return { ok: false, reason: "open_disputes" };
  return { ok: true };
}

/** Whether a recalculation changed a result (new results count as changed). */
export const changedAmount = (before: string | undefined, after: string) =>
  before === undefined || toPaisa(before) !== toPaisa(after);

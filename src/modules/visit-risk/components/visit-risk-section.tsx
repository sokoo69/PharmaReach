"use client";

import { useListVisitRisksQuery } from "../api";
import { RiskCard } from "./risk-card";

/** On the visit page, for reviewers: its flag, if it has one. */
export function VisitRiskSection({ dcrId }: { dcrId: string }) {
  const { data } = useListVisitRisksQuery({ dcrId });
  const risk = data?.items[0];
  return risk ? <RiskCard risk={risk} onVisitPage /> : null;
}

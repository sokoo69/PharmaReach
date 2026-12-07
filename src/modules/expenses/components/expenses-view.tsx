"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { cn } from "@/lib/cn";
import { ExpenseList } from "./expense-list";
import { ExpenseSummaryView } from "./expense-summary";

type Tab = "claims" | "summary";

/** Area managers approve claims; Accounts reimburses from the monthly summary. */
export function ExpensesView(props: {
  userId: string;
  canDecide: boolean;
  canReimburse: boolean;
  canExport: boolean;
}) {
  const t = useTranslations("expenses");
  const [tab, setTab] = useState<Tab>(props.canReimburse ? "summary" : "claims");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div role="tablist" aria-label={t("title")} className="flex gap-1 border-b border-slate-200">
        {(["claims", "summary"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "-mb-px h-11 border-b-2 px-4 text-sm font-medium",
              tab === k
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-slate-600 hover:text-slate-900",
            )}
          >
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>
      {tab === "claims" ? (
        <ExpenseList
          userId={props.userId}
          canDecide={props.canDecide}
          initialStatus={props.canDecide ? "SUBMITTED" : props.canReimburse ? "APPROVED" : ""}
        />
      ) : (
        <ExpenseSummaryView canReimburse={props.canReimburse} canExport={props.canExport} />
      )}
    </div>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { useGetSampleOptionsQuery } from "../api";
import { AllocateTab } from "./allocate-tab";
import { BatchesTab } from "./batches-tab";
import { StockView } from "./stock-view";

type Tab = "batches" | "allocate" | "stock";

/** Samples for product managers (batches + allocation) and anyone reviewing MPO stock. */
export function SamplesView({ canAllocate }: { canAllocate: boolean }) {
  const t = useTranslations("samples");
  const [tab, setTab] = useState<Tab>(canAllocate ? "allocate" : "stock");
  const tabs: Tab[] = canAllocate ? ["allocate", "batches", "stock"] : ["stock"];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label={t("title")}
          className="flex gap-1 border-b border-slate-200"
        >
          {tabs.map((k) => (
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
      )}
      <div role="tabpanel">
        {tab === "batches" && <BatchesTab canManage={canAllocate} />}
        {tab === "allocate" && <AllocateTab canAllocate={canAllocate} />}
        {tab === "stock" && <StockTab canPick={canAllocate} />}
      </div>
    </div>
  );
}

/** Stock of a chosen MPO (allocators) or one's own. */
function StockTab({ canPick }: { canPick: boolean }) {
  const t = useTranslations("samples");
  const { data: options } = useGetSampleOptionsQuery(undefined, { skip: !canPick });
  const [mpoId, setMpoId] = useState("");
  if (!canPick) return <StockView />;
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Select
        label={t("mpo")}
        value={mpoId}
        onChange={(e) => setMpoId(e.target.value)}
        placeholder={t("chooseMpo")}
        options={(options?.people ?? []).map((p) => ({
          value: p.id,
          label: `${p.name} · ${p.territoryCode}`,
        }))}
      />
      {mpoId && <StockView key={mpoId} userId={mpoId} />}
    </div>
  );
}

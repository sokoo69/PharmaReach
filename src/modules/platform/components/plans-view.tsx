"use client";

import { Pencil, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, type Column } from "@/components/ui/table";
import { useListPlansQuery } from "../api";
import type { PlanAdminDto } from "../schema";
import { ErrorNote, useMoney } from "./common";
import { PlanDialog } from "./plan-dialog";

export function PlansView() {
  const t = useTranslations("platform.plans");
  const tFeature = useTranslations("billing.features");
  const format = useFormatter();
  const money = useMoney();
  const { data, error } = useListPlansQuery();
  const [editing, setEditing] = useState<PlanAdminDto | "new" | null>(null);
  const limit = (n: number | null) => (n === null ? t("unlimited") : format.number(n));

  const columns: Column<PlanAdminDto>[] = [
    {
      key: "name",
      header: t("name"),
      cell: (p) => (
        <span className="flex flex-col">
          <span className="font-medium text-slate-900">{p.name}</span>
          <span className="font-mono text-xs text-slate-500">{p.code}</span>
        </span>
      ),
    },
    { key: "price", header: t("price"), align: "right", cell: (p) => money(p.priceMonthly) },
    { key: "users", header: t("users"), align: "right", cell: (p) => limit(p.maxUsers) },
    { key: "mpos", header: t("mpos"), align: "right", cell: (p) => limit(p.maxMpos) },
    {
      key: "features",
      header: t("features"),
      cell: (p) =>
        p.features.length ? (
          <ul className="flex flex-col gap-0.5">
            {p.features.map((f) => (
              <li key={f}>{tFeature(f)}</li>
            ))}
          </ul>
        ) : (
          t("coreOnly")
        ),
    },
    {
      key: "companies",
      header: t("companies"),
      align: "right",
      cell: (p) => format.number(p.companies),
    },
    {
      key: "active",
      header: t("status"),
      cell: (p) => (
        <Badge tone={p.isActive ? "brand" : "neutral"}>
          {p.isActive ? t("active") : t("hidden")}
        </Badge>
      ),
    },
    {
      key: "edit",
      header: <span className="sr-only">{t("edit")}</span>,
      align: "right",
      cell: (p) => (
        <Button
          size="sm"
          variant="ghost"
          aria-label={t("editTitle", { name: p.name })}
          onClick={() => setEditing(p)}
        >
          <Pencil className="size-4" aria-hidden />
          {t("edit")}
        </Button>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            {t("add")}
          </Button>
        }
      />
      <ErrorNote error={error} />
      <Table
        columns={columns}
        rows={data ?? []}
        getRowKey={(p) => p.id}
        loading={!data && !error}
        caption={t("title")}
      />
      {editing && (
        <PlanDialog plan={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

"use client";

import { Eye } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, type Column } from "@/components/ui/table";
import { useTenantUsageQuery } from "../api";
import type { TenantUsage } from "../schema";
import { ErrorNote, Stat, STATE_TONE, useMoney } from "./common";
import { SetPlanDialog } from "./set-plan-dialog";
import { SupportViewDialog } from "./support-view-dialog";

export function TenantDetailView({ id }: { id: string }) {
  const t = useTranslations("platform.tenant");
  const tBilling = useTranslations("billing");
  const tTenant = useTranslations("tenantsPage");
  const format = useFormatter();
  const money = useMoney();
  const { data, error } = useTenantUsageQuery(id);
  const [dialog, setDialog] = useState<"plan" | "view" | null>(null);
  const day = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });

  if (error) return <ErrorNote error={error} />;
  if (!data) return <p className="text-sm text-slate-500">{t("loading")}</p>;
  const { plan, usage, recent } = data;
  const outOf = (max: number | null) => (max === null ? t("noLimit") : t("limit", { max }));
  const invoiceColumns: Column<TenantUsage["invoices"][number]>[] = [
    { key: "number", header: tBilling("invoiceNo"), cell: (i) => i.number },
    { key: "date", header: tBilling("date"), cell: (i) => day(i.createdAt) },
    { key: "plan", header: tBilling("plan"), cell: (i) => i.planName },
    { key: "amount", header: tBilling("amount"), align: "right", cell: (i) => money(i.amount) },
    {
      key: "status",
      header: tBilling("status"),
      cell: (i) => tBilling(`invoiceStatus.${i.status}`),
    },
  ];
  const viewColumns: Column<TenantUsage["supportViews"][number]>[] = [
    {
      key: "when",
      header: t("when"),
      cell: (v) =>
        format.dateTime(new Date(v.startedAt), { dateStyle: "medium", timeStyle: "short" }),
    },
    { key: "admin", header: t("admin"), cell: (v) => v.admin },
    { key: "reason", header: t("reason"), cell: (v) => v.reason },
  ];
  return (
    <div className="flex flex-col gap-6">
      <Link href="/super/tenants" className="text-brand-700 text-sm hover:underline">
        {t("back")}
      </Link>
      <PageHeader
        title={data.tenant.name}
        subtitle={t("since", { slug: data.tenant.slug, when: day(data.tenant.createdAt) })}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setDialog("view")}>
              <Eye className="size-4" aria-hidden />
              {t("viewAs")}
            </Button>
            <Button onClick={() => setDialog("plan")}>{t("changePlan")}</Button>
          </div>
        }
      />
      <section className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold text-slate-900">
            {plan.subscribed?.name ?? plan.rules.name}
          </span>
          <Badge tone={STATE_TONE[plan.state]}>{tBilling(`state.${plan.state}`)}</Badge>
          {data.tenant.status === "SUSPENDED" && (
            <Badge tone="danger">{tTenant("status.SUSPENDED")}</Badge>
          )}
        </div>
        <p className="text-slate-600">
          {plan.subscribed?.periodEnd
            ? t("until", { when: day(plan.subscribed.periodEnd) })
            : t("noEnd")}
          {plan.state === "EXPIRED" && ` ${t("freeRules")}`}
        </p>
      </section>
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label={t("users")}
          value={format.number(usage.users)}
          note={outOf(plan.rules.maxUsers)}
        />
        <Stat
          label={t("mpos")}
          value={format.number(usage.mpos)}
          note={outOf(plan.rules.maxMpos)}
        />
        <Stat
          label={t("visits")}
          value={format.number(recent.visits)}
          note={t("activeMpos", { count: recent.activeMpos })}
        />
        <Stat label={t("orders")} value={format.number(recent.orders)} note={t("last30")} />
      </dl>
      <p className="text-sm text-slate-600">
        {t("data", data.data)}{" "}
        {data.lastActivityAt
          ? t("lastActivity", {
              when: format.dateTime(new Date(data.lastActivityAt), {
                dateStyle: "medium",
                timeStyle: "short",
              }),
            })
          : t("noActivity")}
      </p>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{tBilling("invoicesTitle")}</h2>
        <Table
          columns={invoiceColumns}
          rows={data.invoices}
          getRowKey={(i) => i.id}
          caption={tBilling("invoicesTitle")}
          emptyMessage={tBilling("noInvoices")}
        />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("viewsTitle")}</h2>
        <Table
          columns={viewColumns}
          rows={data.supportViews}
          getRowKey={(v) => v.id}
          caption={t("viewsTitle")}
          emptyMessage={t("noViews")}
        />
      </section>
      {dialog === "plan" && <SetPlanDialog tenant={data.tenant} onClose={() => setDialog(null)} />}
      {dialog === "view" && (
        <SupportViewDialog tenant={data.tenant} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

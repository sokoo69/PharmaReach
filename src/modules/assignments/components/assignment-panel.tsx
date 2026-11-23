"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, type Column } from "@/components/ui/table";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { rangeStatus } from "../effective";
import type { AssignmentDto, AssignmentHistory, AssignmentKind } from "../schema";
import { AssignModal, EndAssignmentModal } from "./assignment-modals";

const TONE = { CURRENT: "brand", UPCOMING: "warning", PAST: "neutral" } as const;

type Props = {
  userId: string;
  kind: AssignmentKind;
  history: AssignmentHistory | undefined;
  loading: boolean;
  canManage: boolean;
  userDisabled: boolean;
};

/** One kind's current assignment, actions and full history (newest first). */
export function AssignmentPanel({
  userId,
  kind,
  history,
  loading,
  canManage,
  userDisabled,
}: Props) {
  const t = useTranslations("assignments");
  const tOrg = useTranslations("orgPage");
  const format = useFormatter();
  const [modal, setModal] = useState<"assign" | "end" | null>(null);

  const rows = history?.[kind] ?? [];
  const today = dhakaDate(new Date());
  const open = rows.find((r) => r.endDate === null) ?? null;
  const current = rows.find((r) => rangeStatus(r, today) === "CURRENT") ?? null;
  // Calendar days, so format in UTC to avoid shifting the day.
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });

  const columns: Column<AssignmentDto>[] = [
    {
      key: "unit",
      header: t("colUnit"),
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-2">
          {kind === "MANAGER" && <Badge>{tOrg(`types.${r.node.type}`)}</Badge>}
          <span className="font-mono text-slate-600">{r.node.code}</span>
          <span className="font-medium text-slate-900">{r.node.name}</span>
          {r.node.deleted && <Badge tone="danger">{t("deletedUnit")}</Badge>}
        </div>
      ),
    },
    { key: "from", header: t("colFrom"), cell: (r) => day(r.startDate) },
    {
      key: "last",
      header: t("colLastDay"),
      // endDate is exclusive; people read the last day they held the unit.
      cell: (r) => (r.endDate ? day(addDays(r.endDate, -1)) : t("present")),
    },
    {
      key: "status",
      header: t("colStatus"),
      cell: (r) => {
        const s = rangeStatus(r, today);
        return <Badge tone={TONE[s]}>{t(`status.${s}`)}</Badge>;
      },
    },
  ];

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{t(`${kind}.title`)}</h2>
          <p className="text-sm text-slate-600">
            {current
              ? t("currentlyAt", { unit: `${current.node.code} · ${current.node.name}` })
              : t(`${kind}.none`)}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => setModal("assign")}
              disabled={userDisabled}
              title={userDisabled ? t("errors.user_disabled") : undefined}
            >
              {open ? t("transfer") : t("assign")}
            </Button>
            {open && (
              <Button size="sm" variant="secondary" onClick={() => setModal("end")}>
                {t("end")}
              </Button>
            )}
          </div>
        )}
      </div>
      <Table
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        loading={loading}
        emptyMessage={t("noHistory")}
        caption={t(`${kind}.title`)}
      />
      {modal === "assign" && (
        <AssignModal userId={userId} kind={kind} open={open} onClose={() => setModal(null)} />
      )}
      {modal === "end" && open && (
        <EndAssignmentModal userId={userId} open={open} onClose={() => setModal(null)} />
      )}
    </section>
  );
}

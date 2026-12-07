"use client";

import { Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useOnline } from "@/lib/offline/hooks";
import { useListReturnsQuery } from "../api";
import { ReturnForm } from "./return-form";
import { ReturnDetail, ReturnStatusBadge, useMoney } from "./returns-view";

/** MPO: own-territory return claims and filing a new one (needs a connection). */
export function MpoReturns() {
  const t = useTranslations("returns");
  const format = useFormatter();
  const money = useMoney();
  const online = useOnline();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data } = useListReturnsQuery({ pageSize: 50 }, { skip: !online });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-slate-900">{t("title")}</h1>
        <Button onClick={() => setCreating(true)} disabled={!online}>
          <Plus className="size-4" aria-hidden />
          {t("new")}
        </Button>
      </div>
      {!online ? (
        <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
          {t("needOnline")}
        </p>
      ) : !data?.items.length ? (
        <p className="py-6 text-center text-sm text-slate-500">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {data.items.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setOpenId(r.id)}
                className="flex min-h-14 w-full flex-col gap-0.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <span className="flex w-full items-center gap-2">
                  <span className="flex-1 font-medium text-slate-900">{r.pharmacy.name}</span>
                  <ReturnStatusBadge status={r.status} />
                </span>
                <span className="text-xs text-slate-500">
                  <span className="font-mono">{r.claimNo}</span> ·{" "}
                  {format.dateTime(new Date(r.createdAt), { dateStyle: "medium" })} ·{" "}
                  {money(r.amount)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <Modal open size="lg" title={t("new")} onClose={() => setCreating(false)}>
          <ReturnForm onDone={() => setCreating(false)} />
        </Modal>
      )}
      {openId && <ReturnDetail id={openId} canDecide={false} onClose={() => setOpenId(null)} />}
    </div>
  );
}

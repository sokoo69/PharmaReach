"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Modal } from "@/components/ui/modal";
import type { AuditEntryDto } from "../schema";
import { useAuditLabels } from "./use-audit-labels";

const show = (value: unknown) =>
  value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value, null, 1);

export function AuditDetailModal({
  entry,
  onClose,
}: {
  entry: AuditEntryDto;
  onClose: () => void;
}) {
  const t = useTranslations("auditPage");
  const format = useFormatter();
  const labels = useAuditLabels();
  const fields = [
    ...new Set([...Object.keys(entry.before ?? {}), ...Object.keys(entry.after ?? {})]),
  ];

  return (
    <Modal open onClose={onClose} title={labels.action(entry.action)} size="lg">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-500">{t("colWhen")}</dt>
        <dd>
          {format.dateTime(new Date(entry.createdAt), { dateStyle: "medium", timeStyle: "medium" })}
        </dd>
        <dt className="text-slate-500">{t("colWho")}</dt>
        <dd>
          {entry.actor
            ? `${entry.actor.name}${entry.actor.email ? ` (${entry.actor.email})` : ""}`
            : t("system")}
        </dd>
        <dt className="text-slate-500">{t("colEntity")}</dt>
        <dd>
          {labels.entity(entry.entity)}{" "}
          <code className="text-xs text-slate-500">{entry.entityId}</code>
        </dd>
        {entry.ip && (
          <>
            <dt className="text-slate-500">{t("ip")}</dt>
            <dd>{entry.ip}</dd>
          </>
        )}
      </dl>
      <h3 className="mt-5 mb-2 text-sm font-semibold text-slate-900">{t("changes")}</h3>
      {fields.length === 0 ? (
        <p className="text-sm text-slate-500">{t("noChanges")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("field")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("before")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("after")}
                </th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f} className="border-t border-slate-100 align-top">
                  <th scope="row" className="px-3 py-2 text-left font-medium text-slate-700">
                    {labels.field(f)}
                  </th>
                  <td className="px-3 py-2 break-all whitespace-pre-wrap text-red-700">
                    {show(entry.before?.[f])}
                  </td>
                  <td className="text-brand-700 px-3 py-2 break-all whitespace-pre-wrap">
                    {show(entry.after?.[f])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

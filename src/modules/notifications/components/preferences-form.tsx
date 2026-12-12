"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useNotificationPreferencesQuery, useSaveNotificationPreferencesMutation } from "../api";
import type { Category, Channels } from "../catalog";
import type { PreferencesDto } from "../schema";

const CHANNELS = ["inApp", "email", "sms"] as const;

export function PreferencesForm() {
  const tCommon = useTranslations("common");
  const message = useApiErrorMessage();
  const { data, error, isLoading } = useNotificationPreferencesQuery();
  if (isLoading) return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  if (!data) return <p className="text-sm text-red-700">{message(error)}</p>;
  return <Form initial={data} />;
}

function Form({ initial }: { initial: PreferencesDto }) {
  const t = useTranslations("notifications");
  const tCommon = useTranslations("common");
  const message = useApiErrorMessage();
  const [rows, setRows] = useState(initial.preferences);
  const [save, { isLoading, isSuccess, error, reset }] = useSaveNotificationPreferencesMutation();
  const usable = { inApp: true, email: !!initial.email, sms: !!initial.phone };

  const set = (category: Category, channel: keyof Channels, on: boolean) => {
    reset();
    setRows((all) => all.map((r) => (r.category === category ? { ...r, [channel]: on } : r)));
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save({ preferences: rows });
      }}
    >
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <caption className="sr-only">{t("preferences")}</caption>
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3 text-left font-medium">
                {t("category")}
              </th>
              {CHANNELS.map((c) => (
                <th key={c} scope="col" className="px-2 py-3 text-center font-medium">
                  {t(`channels.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.category} className="border-t border-slate-100">
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <span className="block font-medium text-slate-900">
                    {t(`categories.${r.category}.name`)}
                  </span>
                  <span className="text-xs text-slate-500">
                    {t(`categories.${r.category}.hint`)}
                  </span>
                </th>
                {CHANNELS.map((c) => (
                  <td key={c} className="px-2 py-3 text-center">
                    <input
                      type="checkbox"
                      className="accent-brand-600 size-5"
                      checked={r[c] && usable[c]}
                      disabled={!usable[c]}
                      onChange={(e) => set(r.category, c, e.target.checked)}
                      aria-label={t("toggle", {
                        category: t(`categories.${r.category}.name`),
                        channel: t(`channels.${c}`),
                      })}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        {t("destinations", {
          email: initial.email ?? t("notSet"),
          phone: initial.phone ?? t("notSet"),
        })}
      </p>
      <div className="flex items-center gap-3">
        <Button type="submit" loading={isLoading}>
          {tCommon("save")}
        </Button>
        {isSuccess && (
          <span role="status" className="text-brand-700 text-sm">
            {t("saved")}
          </span>
        )}
        {error && (
          <span role="alert" className="text-sm text-red-700">
            {message(error)}
          </span>
        )}
      </div>
    </form>
  );
}

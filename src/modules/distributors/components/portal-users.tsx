"use client";

import { UserMinus, UserPlus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { dayToDate } from "@/lib/dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import {
  useLinkPortalUserMutation,
  usePortalUsersQuery,
  useUnlinkPortalUserMutation,
} from "../api";

/** Section of the distributor dialog: who signs in to the portal for this distributor. */
export function PortalUsers({ distributorId }: { distributorId: string }) {
  const t = useTranslations("distributorsPage.portal");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const message = useApiErrorMessage();
  const { data, error } = usePortalUsersQuery(distributorId);
  const [link, linking] = useLinkPortalUserMutation();
  const [unlink, unlinking] = useUnlinkPortalUserMutation();
  const [userId, setUserId] = useState("");
  const failed = error ?? linking.error ?? unlinking.error;

  return (
    <section className="mt-6 flex flex-col gap-3 border-t border-slate-200 pt-4 text-sm">
      <div>
        <h3 className="font-semibold text-slate-900">{t("title")}</h3>
        <p className="text-slate-600">{t("hint")}</p>
      </div>
      {failed && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
          {message(failed)}
        </p>
      )}
      {!data ? (
        !error && <p className="text-slate-500">{tCommon("loading")}</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {data.users.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <span className="font-medium text-slate-900">{u.user.name}</span>{" "}
                  <span className="text-xs text-slate-500">
                    {t("since", {
                      day: format.dateTime(dayToDate(u.since), {
                        dateStyle: "medium",
                        timeZone: "UTC",
                      }),
                    })}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={unlinking.isLoading && unlinking.originalArgs === u.id}
                  onClick={() => {
                    if (window.confirm(t("removeConfirm", { name: u.user.name }))) {
                      void unlink(u.id);
                    }
                  }}
                >
                  <UserMinus className="size-4" aria-hidden />
                  {t("remove")}
                </Button>
              </li>
            ))}
            {!data.users.length && <li className="py-2 text-slate-500">{t("none")}</li>}
          </ul>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Select
                label={t("add")}
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder={
                  data.candidates.length ? tCommon("selectPlaceholder") : t("noCandidates")
                }
                options={data.candidates.map((c) => ({
                  value: c.id,
                  label: [c.name, c.phone ?? c.email].filter(Boolean).join(" · "),
                }))}
              />
            </div>
            <Button
              variant="secondary"
              disabled={!userId}
              loading={linking.isLoading}
              onClick={() =>
                void link({ id: distributorId, userId })
                  .unwrap()
                  .then(
                    () => setUserId(""),
                    () => undefined,
                  )
              }
            >
              <UserPlus className="size-4" aria-hidden />
              {t("addButton")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

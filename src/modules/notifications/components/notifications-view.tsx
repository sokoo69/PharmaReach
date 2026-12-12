"use client";

import { CheckCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { cn } from "@/lib/cn";
import { useApiErrorMessage } from "@/store/use-api-error";
import {
  useListNotificationsQuery,
  useMarkNotificationsReadMutation,
  useUnreadNotificationsQuery,
} from "../api";
import type { NotificationApp } from "../catalog";
import { NotificationList } from "./notification-list";
import { PreferencesForm } from "./preferences-form";

const TABS = ["all", "unread", "preferences"] as const;
type Tab = (typeof TABS)[number];
const PAGE_SIZE = 20;

export function NotificationsView({ app }: { app: NotificationApp }) {
  const t = useTranslations("notifications");
  const [tab, setTab] = useState<Tab>("all");
  const { data: count } = useUnreadNotificationsQuery();
  const [markRead, marking] = useMarkNotificationsReadMutation();

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader
        title={t("title")}
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={!count?.unread}
            loading={marking.isLoading}
            onClick={() => void markRead({ all: true })}
          >
            <CheckCheck className="size-4" aria-hidden />
            {t("markAll")}
          </Button>
        }
      />
      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium",
              tab === k
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-slate-600 hover:text-slate-900",
            )}
          >
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>
      {tab === "preferences" ? (
        <PreferencesForm />
      ) : (
        <Feed key={tab} unread={tab === "unread"} app={app} />
      )}
    </div>
  );
}

function Feed({ unread, app }: { unread: boolean; app: NotificationApp }) {
  const tCommon = useTranslations("common");
  const message = useApiErrorMessage();
  const [page, setPage] = useState(1);
  const { data, error, isLoading } = useListNotificationsQuery(
    { page, pageSize: PAGE_SIZE, unread },
    { refetchOnMountOrArgChange: true },
  );
  if (isLoading) return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  if (!data) return <p className="text-sm text-red-700">{message(error)}</p>;
  return (
    <>
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <NotificationList items={data.items} app={app} />
      </div>
      {data.total > PAGE_SIZE && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPageChange={setPage} />
      )}
    </>
  );
}

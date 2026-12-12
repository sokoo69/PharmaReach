"use client";

import { RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, type Column } from "@/components/ui/table";
import { useSystemHealthQuery } from "../api";
import type { QueueHealth, SystemHealth } from "../schema";
import { ErrorNote, Stat } from "./common";

const POLL_MS = 30_000;
const SOURCES = ["api", "page", "worker"] as const;

type Problem = { key: string; at: string; where: string; message: string };

export function HealthView() {
  const t = useTranslations("platform.health");
  const format = useFormatter();
  const { data, error, isFetching, refetch } = useSystemHealthQuery(undefined, {
    pollingInterval: POLL_MS,
  });
  const time = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  const queueColumns: Column<QueueHealth>[] = [
    { key: "name", header: t("queue"), cell: (q) => t(`queues.${q.name as "imports"}`) },
    ...(["waiting", "active", "delayed", "failed", "completed"] as const).map(
      (k): Column<QueueHealth> => ({
        key: k,
        header: t(k),
        align: "right",
        cell: (q) =>
          q.counts ? (
            <span
              className={
                k === "failed" && q.counts[k] > 0 ? "font-semibold text-red-700" : undefined
              }
            >
              {format.number(q.counts[k])}
            </span>
          ) : (
            "—"
          ),
      }),
    ),
    {
      key: "workers",
      header: t("workers"),
      cell: (q) =>
        q.workers > 0 ? (
          <Badge tone="brand">{t("running", { count: q.workers })}</Badge>
        ) : (
          <Badge tone="danger">{t("noWorker")}</Badge>
        ),
    },
  ];
  const problemColumns: Column<Problem>[] = [
    { key: "at", header: t("when"), cell: (p) => time(p.at) },
    { key: "where", header: t("where"), cell: (p) => <span className="break-all">{p.where}</span> },
    {
      key: "message",
      header: t("message"),
      cell: (p) => <span className="font-mono text-xs break-all">{p.message}</span>,
    },
  ];
  const service = (s: SystemHealth["database"]) => (s.ok ? t("up", { ms: s.ms }) : t("down"));
  const failedWork = data
    ? data.failed24h.messages + data.failed24h.imports + data.failed24h.exports
    : 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={data ? t("checkedAt", { when: time(data.checkedAt) }) : t("subtitle")}
        actions={
          <Button variant="secondary" loading={isFetching} onClick={() => void refetch()}>
            <RefreshCw className="size-4" aria-hidden />
            {t("refresh")}
          </Button>
        }
      />
      <ErrorNote error={error} />
      {data && (
        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label={t("database")} value={service(data.database)} warn={!data.database.ok} />
          <Stat label={t("redis")} value={service(data.redis)} warn={!data.redis.ok} />
          <Stat
            label={t("errors24h")}
            value={
              data.errors
                ? format.number(SOURCES.reduce((n, s) => n + data.errors!.last24h[s], 0))
                : "—"
            }
            note={
              data.errors &&
              SOURCES.map((s) =>
                t("sourceCount", { source: t(`sources.${s}`), count: data.errors!.last24h[s] }),
              ).join(" · ")
            }
            warn={!!data.errors && SOURCES.some((s) => data.errors!.last24h[s] > 0)}
          />
          <Stat
            label={t("failedWork")}
            value={format.number(failedWork)}
            note={t("failedWorkNote", data.failed24h)}
            warn={failedWork > 0}
          />
        </dl>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("queuesTitle")}</h2>
        <Table
          columns={queueColumns}
          rows={data?.queues ?? []}
          getRowKey={(q) => q.name}
          loading={!data && !error}
          caption={t("queuesTitle")}
        />
        <p className="text-xs text-slate-500">{t("queuesHint")}</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("failedJobsTitle")}</h2>
        <Table
          columns={problemColumns}
          rows={(data?.failedJobs ?? []).map((j, i) => ({
            key: `${j.queue}-${j.at}-${i}`,
            at: j.at,
            where: `${t(`queues.${j.queue as "imports"}`)} · ${j.name}`,
            message: j.reason,
          }))}
          getRowKey={(p) => p.key}
          loading={!data && !error}
          caption={t("failedJobsTitle")}
          emptyMessage={t("noFailedJobs")}
        />
      </section>
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="text-base font-semibold text-slate-900">{t("errorsTitle")}</h2>
          {data?.errors && (
            <span className="text-sm text-slate-500">
              {t("week", { count: SOURCES.reduce((n, s) => n + data.errors!.last7d[s], 0) })}
            </span>
          )}
        </div>
        <Table
          columns={problemColumns}
          rows={(data?.errors?.recent ?? []).map((e, i) => ({
            key: `${e.at}-${i}`,
            at: e.at,
            where: `${t(`sources.${e.source}`)} · ${e.where}`,
            message: e.message,
          }))}
          getRowKey={(p) => p.key}
          loading={!data && !error}
          caption={t("errorsTitle")}
          emptyMessage={data && !data.errors ? t("errorsUnavailable") : t("noErrors")}
        />
      </section>
    </div>
  );
}

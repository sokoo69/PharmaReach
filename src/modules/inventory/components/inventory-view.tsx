"use client";

import { History, PackagePlus, Search, SlidersHorizontal } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/ui/num";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate } from "@/lib/dates";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import {
  useAdjustStockMutation,
  useGetInventoryOptionsQuery,
  useListMovementsQuery,
  useListStockQuery,
  useReceiveStockMutation,
} from "../api";
import { STOCK_STATES, type StockState } from "../rules";
import {
  STOCK_ADJUST_REASONS,
  adjustInputSchema,
  receiveInputSchema,
  type InventoryOptions,
  type StockAdjustReason,
  type StockItemDto,
} from "../schema";

const PAGE_SIZE = 25;
const STATE_TONE: Record<StockState, "brand" | "warning" | "danger" | "neutral"> = {
  ok: "brand",
  near_expiry: "warning",
  expired: "danger",
  out_of_stock: "neutral",
};
const REASONS = ["batch_expired", "expiry_mismatch", "too_much", "below_zero"] as const;

function useFailure() {
  const t = useTranslations("inventoryPage");
  const generic = useApiErrorMessage();
  return (err: unknown) => {
    if (!err) return null;
    const known = REASONS.find((r) => r === apiErrorReason(err));
    return known ? t(`errors.${known}`) : generic(err);
  };
}

function useDay() {
  const format = useFormatter();
  return (d: string) => format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
}

/** Depot stock by batch and expiry. Depot Managers see and change only their own depot. */
export function InventoryView({ canManage }: { canManage: boolean }) {
  const t = useTranslations("inventoryPage");
  const format = useFormatter();
  const day = useDay();
  const failure = useFailure();
  const { data: options } = useGetInventoryOptionsQuery();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [depotId, setDepotId] = useState("");
  const [productId, setProductId] = useState("");
  const [state, setState] = useState<StockState | "">("");
  const [showEmpty, setShowEmpty] = useState(false);
  const [page, setPage] = useState(1);
  const [receiving, setReceiving] = useState(false);
  const [adjusting, setAdjusting] = useState<StockItemDto | null>(null);
  const [history, setHistory] = useState<StockItemDto | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isFetching, error } = useListStockQuery({
    page,
    pageSize: PAGE_SIZE,
    q,
    depotId,
    productId,
    state: state || undefined,
    inStockOnly: !showEmpty,
  });
  const reset =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };
  const singleDepot = options?.depots.length === 1;

  const columns: Column<StockItemDto>[] = [
    {
      key: "product",
      header: t("product"),
      cell: (s) => (
        <div>
          <p className="font-medium text-slate-900">{s.product.name}</p>
          <p className="font-mono text-xs text-slate-500">{s.product.code}</p>
        </div>
      ),
    },
    ...(singleDepot
      ? []
      : [{ key: "depot", header: t("depot"), cell: (s: StockItemDto) => s.depot.code }]),
    {
      key: "batch",
      header: t("batch"),
      cell: (s) => <span className="font-mono">{s.batchNo}</span>,
    },
    { key: "expiry", header: t("expiry"), cell: (s) => day(s.expiry) },
    {
      key: "state",
      header: t("state"),
      cell: (s) => <Badge tone={STATE_TONE[s.state]}>{t(`states.${s.state}`)}</Badge>,
    },
    {
      key: "qty",
      header: t("qty"),
      align: "right",
      cell: (s) => <span className="font-semibold tabular-nums">{format.number(s.qty)}</span>,
    },
    {
      key: "actions",
      header: <span className="sr-only">{t("actions")}</span>,
      align: "right",
      cell: (s) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setHistory(s)}
            aria-label={t("historyOf", { batch: s.batchNo })}
          >
            <History className="size-4" aria-hidden />
          </Button>
          {canManage && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setAdjusting(s)}
              aria-label={t("adjustOf", { batch: s.batchNo })}
            >
              <SlidersHorizontal className="size-4" aria-hidden />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          canManage && (
            <Button onClick={() => setReceiving(true)} disabled={!options?.depots.length}>
              <PackagePlus className="size-4" aria-hidden />
              {t("receive")}
            </Button>
          )
        }
      />
      <div className="grid items-center gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={t("searchPlaceholder")}
            placeholder={t("searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        {!singleDepot && (
          <Select
            aria-label={t("depot")}
            value={depotId}
            onChange={(e) => reset(setDepotId)(e.target.value)}
            placeholder={t("allDepots")}
            options={(options?.depots ?? []).map((d) => ({
              value: d.id,
              label: `${d.code} · ${d.name}`,
            }))}
          />
        )}
        <Select
          aria-label={t("product")}
          value={productId}
          onChange={(e) => reset(setProductId)(e.target.value)}
          placeholder={t("allProducts")}
          options={(options?.products ?? []).map((p) => ({
            value: p.id,
            label: `${p.name} (${p.code})`,
          }))}
        />
        <Select
          aria-label={t("state")}
          value={state}
          onChange={(e) => reset(setState)(e.target.value as StockState | "")}
          placeholder={t("allStates")}
          options={STOCK_STATES.map((s) => ({ value: s, label: t(`states.${s}`) }))}
        />
        <Checkbox
          label={t("showEmpty")}
          checked={showEmpty}
          onChange={(e) => reset(setShowEmpty)(e.target.checked)}
        />
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {failure(error)}
        </p>
      ) : (
        <>
          {data && (
            <p className="text-sm text-slate-600">
              {t("summary", {
                lines: data.meta.total ?? 0,
                units: format.number(data.meta.units ?? 0),
              })}
            </p>
          )}
          <Table
            columns={columns}
            rows={data?.items ?? []}
            getRowKey={(s) => s.id}
            loading={isFetching && !data}
            caption={t("title")}
            emptyMessage={options && !options.depots.length ? t("noDepot") : undefined}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={data?.meta.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
      {receiving && options && (
        <ReceiveModal options={options} onClose={() => setReceiving(false)} />
      )}
      {adjusting && <AdjustModal item={adjusting} onClose={() => setAdjusting(null)} />}
      {history && <HistoryModal item={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

function ReceiveModal({ options, onClose }: { options: InventoryOptions; onClose: () => void }) {
  const t = useTranslations("inventoryPage");
  const tCommon = useTranslations("common");
  const failure = useFailure();
  const [receive, { isLoading, error }] = useReceiveStockMutation();
  const [form, setForm] = useState({
    depotId: options.depots.length === 1 ? options.depots[0].id : "",
    productId: "",
    batchNo: "",
    expiry: "",
    qty: "",
    reference: "",
    note: "",
  });
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { ...form, qty: form.qty.trim() === "" ? Number.NaN : Number(form.qty) };
    const parsed = receiveInputSchema.safeParse(body);
    if (!parsed.success) {
      setInvalid(new Set(parsed.error.issues.map((i) => String(i.path[0]))));
      return;
    }
    setInvalid(new Set());
    const res = await receive(body);
    if ("data" in res) onClose();
  };
  const err = (key: string) => (invalid.has(key) ? t(`invalid.${key as "qty"}`) : undefined);
  return (
    <Modal
      open
      onClose={onClose}
      title={t("receiveTitle")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="receive-form" loading={isLoading}>
            {t("receive")}
          </Button>
        </>
      }
    >
      <form id="receive-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {failure(error)}
          </p>
        )}
        <Select
          label={t("depot")}
          value={form.depotId}
          onChange={(e) => set("depotId", e.target.value)}
          placeholder={tCommon("selectPlaceholder")}
          error={err("depotId")}
          options={options.depots.map((d) => ({ value: d.id, label: `${d.code} · ${d.name}` }))}
        />
        <Select
          label={t("product")}
          value={form.productId}
          onChange={(e) => set("productId", e.target.value)}
          placeholder={tCommon("selectPlaceholder")}
          error={err("productId")}
          options={options.products.map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t("batch")}
            value={form.batchNo}
            maxLength={40}
            onChange={(e) => set("batchNo", e.target.value)}
            error={err("batchNo")}
          />
          <Input
            type="date"
            label={t("expiry")}
            value={form.expiry}
            onChange={(e) => set("expiry", e.target.value)}
            error={err("expiry")}
          />
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            label={t("qty")}
            value={form.qty}
            onChange={(e) => set("qty", e.target.value)}
            error={err("qty")}
          />
          <Input
            label={t("reference")}
            hint={t("referenceHint")}
            value={form.reference}
            maxLength={60}
            onChange={(e) => set("reference", e.target.value)}
          />
        </div>
        <Input
          label={t("note")}
          value={form.note}
          maxLength={300}
          onChange={(e) => set("note", e.target.value)}
        />
      </form>
    </Modal>
  );
}

function AdjustModal({ item, onClose }: { item: StockItemDto; onClose: () => void }) {
  const t = useTranslations("inventoryPage");
  const tCommon = useTranslations("common");
  const failure = useFailure();
  const [adjust, { isLoading, error }] = useAdjustStockMutation();
  const [direction, setDirection] = useState<"remove" | "add">("remove");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState<StockAdjustReason>("DAMAGED");
  const [note, setNote] = useState("");
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const n = /^\d+$/.test(amount.trim()) ? Number(amount) : Number.NaN;
  const delta = direction === "remove" ? -n : n;
  const after = Number.isNaN(n) ? null : item.qty + delta;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { delta, reason, note };
    const parsed = adjustInputSchema.safeParse(body);
    if (!parsed.success) {
      setInvalid(new Set(parsed.error.issues.map((i) => String(i.path[0]))));
      return;
    }
    setInvalid(new Set());
    const res = await adjust({ id: item.id, body });
    if ("data" in res) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t("adjustTitle", { product: item.product.name, batch: item.batchNo })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="adjust-form" loading={isLoading}>
            {t("adjust")}
          </Button>
        </>
      }
    >
      <form id="adjust-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {failure(error)}
          </p>
        )}
        <p className="text-sm text-slate-600">
          {t("inStock", { qty: item.qty, depot: item.depot.name })}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("direction")}
            value={direction}
            onChange={(e) => setDirection(e.target.value as "remove" | "add")}
            options={[
              { value: "remove", label: t("directions.remove") },
              { value: "add", label: t("directions.add") },
            ]}
          />
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            label={t("amount")}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            error={invalid.has("delta") ? t("invalid.delta") : undefined}
            hint={after !== null ? t("after", { qty: after }) : undefined}
          />
        </div>
        <Select
          label={t("reason")}
          value={reason}
          onChange={(e) => setReason(e.target.value as StockAdjustReason)}
          options={STOCK_ADJUST_REASONS.map((r) => ({ value: r, label: t(`reasons.${r}`) }))}
        />
        <Input
          label={t("note")}
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
          error={invalid.has("note") ? t("invalid.note") : undefined}
        />
      </form>
    </Modal>
  );
}

function HistoryModal({ item, onClose }: { item: StockItemDto; onClose: () => void }) {
  const t = useTranslations("inventoryPage");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const { data, error } = useListMovementsQuery(item.id);
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={t("historyTitle", { product: item.product.name, batch: item.batchNo })}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {tCommon("close")}
        </Button>
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : !data ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {data.map((m) => (
            <li key={m.id} className="flex items-start gap-3 py-2">
              <span
                className={
                  m.qty > 0
                    ? "w-16 text-right font-semibold text-emerald-700 tabular-nums"
                    : "w-16 text-right font-semibold text-red-700 tabular-nums"
                }
              >
                {m.qty > 0 ? "+" : "−"}
                <Num value={Math.abs(m.qty)} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-slate-900">
                  {m.type === "ADJUST"
                    ? t(`reasons.${m.reason ?? "OTHER"}`)
                    : t(`movement.${m.type}`)}
                  {m.reference && ` · ${m.reference}`}
                </p>
                {m.note && <p className="text-slate-600">“{m.note}”</p>}
                <p className="text-xs text-slate-500">
                  {m.by} ·{" "}
                  {format.dateTime(new Date(m.at), { dateStyle: "medium", timeStyle: "short" })}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

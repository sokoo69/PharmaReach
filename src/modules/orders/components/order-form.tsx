"use client";

import { AlertTriangle, ChevronLeft, Minus, Plus, Search, Star, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { flush } from "@/lib/offline/engine";
import { useOfflinePharmacies, useOfflineProducts } from "@/lib/offline/hooks";
import { enqueue, newOpId, nowIso } from "@/lib/offline/outbox";
import type { OfflinePharmacy } from "@/modules/mpo/schema";
import {
  canOrder,
  creditView,
  lineTotal,
  MAX_LINE_QTY,
  MAX_ORDER_LINES,
  orderTotal,
} from "../rules";

const SHOWN = 50;
const clampQty = (n: number) => Math.max(0, Math.min(MAX_LINE_QTY, Math.floor(n) || 0));

/**
 * Takes a pharmacy order from saved data (works with no signal): pick a pharmacy, set quantities,
 * see the total against credit. The order is queued and sent by the sync engine; the server prices
 * it again and routes it to the depot serving the pharmacy's territory.
 */
export function OrderForm({ userId }: { userId: string }) {
  const t = useTranslations("orders");
  const format = useFormatter();
  const router = useRouter();
  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const { data: pharmacies } = useOfflinePharmacies();
  const { data: products } = useOfflineProducts();
  const [pharmacy, setPharmacy] = useState<OfflinePharmacy | null>(null);
  const [pq, setPq] = useState("");
  const [q, setQ] = useState("");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const pharmacyList = useMemo(() => {
    const term = pq.trim().toLowerCase();
    return (pharmacies ?? []).filter(
      (p) => !term || `${p.name} ${p.address} ${p.territoryCode}`.toLowerCase().includes(term),
    );
  }, [pharmacies, pq]);
  const productList = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (products ?? [])
      .filter((p) => !term || `${p.code} ${p.name}`.toLowerCase().includes(term))
      .sort((a, b) => Number(b.isFocus) - Number(a.isFocus) || a.name.localeCompare(b.name));
  }, [products, q]);

  const lines = (products ?? [])
    .filter((p) => (qty[p.id] ?? 0) > 0)
    .map((p) => ({ ...p, qty: qty[p.id] }));
  const total = orderTotal(lines);
  const credit = pharmacy
    ? creditView({ creditLimit: pharmacy.creditLimit, due: pharmacy.dueAmount, total })
    : null;
  const full = lines.length >= MAX_ORDER_LINES;
  const setLine = (id: string, n: number) => setQty((s) => ({ ...s, [id]: clampQty(n) }));

  async function submit() {
    if (!pharmacy || !lines.length) return;
    setSaving(true);
    try {
      const clientUuid = newOpId();
      await enqueue({
        userId,
        visit: clientUuid,
        label: { kind: "PHARMACY", targetId: pharmacy.id, name: pharmacy.name, place: total },
        op: {
          opId: newOpId(),
          at: nowIso(),
          type: "order.create",
          payload: {
            clientUuid,
            pharmacyId: pharmacy.id,
            items: lines.map((l) => ({ productId: l.id, qty: l.qty })),
            note: note.trim() || null,
          },
        },
      });
      void flush(userId);
      router.push("/m/orders");
    } finally {
      setSaving(false);
    }
  }

  if (!pharmacy) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold text-slate-900">{t("pickPharmacy")}</h1>
        <SearchBox label={t("searchPharmacies")} value={pq} onChange={setPq} />
        {!pharmacies?.length ? (
          <p className="py-6 text-center text-sm text-slate-500">{t("noSavedPharmacies")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {pharmacyList.slice(0, SHOWN).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setPharmacy(p)}
                  className="flex min-h-14 w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-slate-50"
                >
                  <span className="flex w-full items-center gap-2">
                    <span className="flex-1 font-medium text-slate-900">{p.name}</span>
                    {!canOrder(p.status) && (
                      <Badge tone="danger">{t(`pharmacyStatus.${p.status}`)}</Badge>
                    )}
                  </span>
                  <span className="text-xs text-slate-500">
                    {p.address} · {t("dueShort", { due: money(p.dueAmount) })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {pharmacyList.length > SHOWN && (
          <p className="text-center text-xs text-slate-500">
            {t("refine", { shown: SHOWN, total: pharmacyList.length })}
          </p>
        )}
      </div>
    );
  }

  const blocked = !canOrder(pharmacy.status);
  return (
    <div className="flex flex-col gap-4 pb-24">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setPharmacy(null)}
          aria-label={t("change")}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </Button>
        <h1 className="flex-1 text-xl font-semibold text-slate-900">{pharmacy.name}</h1>
      </div>

      <section
        aria-label={t("creditTitle")}
        className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
      >
        <Figure label={t("creditLimit")} value={money(pharmacy.creditLimit)} />
        <Figure label={t("due")} value={money(pharmacy.dueAmount)} />
        <Figure
          label={t("available")}
          value={money(credit!.available)}
          danger={Number(credit!.available) < 0}
        />
        <p className="col-span-3 text-xs text-slate-500">{t("creditAsOfSync")}</p>
      </section>

      {blocked && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {t("cannotOrder", { status: t(`pharmacyStatus.${pharmacy.status}`) })}
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("products")}</h2>
        <SearchBox label={t("searchProducts")} value={q} onChange={setQ} />
        {!products?.length ? (
          <p className="py-6 text-center text-sm text-slate-500">{t("noSavedProducts")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {productList.slice(0, SHOWN).map((p) => {
              const n = qty[p.id] ?? 0;
              return (
                <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-1.5 font-medium text-slate-900">
                      {p.isFocus && (
                        <Star
                          className="size-3.5 shrink-0 fill-amber-400 text-amber-500"
                          aria-label={t("focus")}
                        />
                      )}
                      <span className="truncate">{p.name}</span>
                    </span>
                    <span className="text-xs text-slate-500">
                      {p.code} · {money(p.price)}
                      {n > 0 && ` · ${money(lineTotal({ price: p.price, qty: n }))}`}
                    </span>
                  </div>
                  <Stepper
                    value={n}
                    disabled={blocked || (n === 0 && full)}
                    label={t("qtyFor", { name: p.name })}
                    onChange={(v) => setLine(p.id, v)}
                    decLabel={t("less")}
                    incLabel={t("more")}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-slate-900">{t("note")}</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          rows={2}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
      </label>

      <div className="fixed inset-x-0 bottom-16 z-10 border-t border-slate-200 bg-white px-4 py-3 shadow-md">
        <div className="mx-auto flex max-w-lg flex-col gap-2">
          {credit?.overLimit && lines.length > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-amber-800">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
              {t("overLimit")}
            </p>
          )}
          <div className="flex items-center gap-3">
            <div className="flex flex-1 flex-col">
              <span className="text-xs text-slate-500">{t("lines", { count: lines.length })}</span>
              <span className="text-lg font-semibold text-slate-900">{money(total)}</span>
            </div>
            {lines.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setQty({})} aria-label={t("clear")}>
                <X className="size-4" aria-hidden />
              </Button>
            )}
            <Button
              onClick={() => void submit()}
              disabled={blocked || !lines.length}
              loading={saving}
            >
              {t("place")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SearchBox(props: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
        aria-hidden
      />
      <Input
        type="search"
        aria-label={props.label}
        placeholder={props.label}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className="h-12 pl-9 text-base"
      />
    </div>
  );
}

function Figure({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-slate-500">{label}</span>
      <span className={danger ? "font-semibold text-red-700" : "font-semibold text-slate-900"}>
        {value}
      </span>
    </div>
  );
}

function Stepper(props: {
  value: number;
  label: string;
  decLabel: string;
  incLabel: string;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const { value, onChange, disabled } = props;
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="secondary"
        size="sm"
        aria-label={props.decLabel}
        disabled={disabled || value === 0}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="size-4" aria-hidden />
      </Button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={MAX_LINE_QTY}
        aria-label={props.label}
        value={value || ""}
        placeholder="0"
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-10 w-16 rounded-md border border-slate-300 text-center text-base"
      />
      <Button
        variant="secondary"
        size="sm"
        aria-label={props.incLabel}
        disabled={disabled || value >= MAX_LINE_QTY}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

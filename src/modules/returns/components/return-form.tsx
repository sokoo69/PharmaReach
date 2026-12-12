"use client";

import { Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { dhakaDate } from "@/lib/dates";
import { useListOrdersQuery } from "@/modules/orders/api";
import { useListPharmaciesQuery } from "@/modules/pharmacies/api";
import { useListProductsQuery } from "@/modules/products/api";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useCreateReturnMutation } from "../api";
import { checkLine, MAX_RETURN_LINES, RETURN_CONDITIONS, type ReturnCondition } from "../rules";
import type { ReturnDto } from "../schema";

type Line = {
  productId: string;
  batchNo: string;
  expiry: string;
  qty: string;
  condition: ReturnCondition;
};
const emptyLine = (): Line => ({
  productId: "",
  batchNo: "",
  expiry: "",
  qty: "",
  condition: "DAMAGED",
});
const REASONS = [
  "good_but_expired",
  "expired_not_expired",
  "over_returned",
  "order_not_delivered",
  "no_depot",
] as const;

/** File a return claim: pharmacy, optional delivered order, and the goods coming back. */
export function ReturnForm({ onDone }: { onDone: (claim: ReturnDto) => void }) {
  const t = useTranslations("returns");
  const generic = useApiErrorMessage();
  const format = useFormatter();
  const [pq, setPq] = useState("");
  const [pharmacyId, setPharmacyId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [shown, setShown] = useState(false);
  const { data: pharmacies } = useListPharmaciesQuery({
    page: 1,
    pageSize: 20,
    q: pq || undefined,
  });
  const { data: orders } = useListOrdersQuery(
    { pharmacyId, status: "DELIVERED", pageSize: 50 },
    { skip: !pharmacyId },
  );
  const { data: products } = useListProductsQuery({ page: 1, pageSize: 100 });
  const [create, state] = useCreateReturnMutation();
  const order = orders?.items.find((o) => o.id === orderId);
  const productOptions = useMemo(
    () =>
      order
        ? order.items.map((i) => ({
            value: i.productId,
            label: `${i.name} (${i.code}) × ${format.number(i.qty)}`,
          }))
        : (products?.items ?? []).map((p) => ({ value: p.id, label: `${p.name} (${p.code})` })),
    [order, products, format],
  );
  const today = dhakaDate(new Date());
  const lineError = (l: Line) => {
    if (!l.productId || !l.batchNo.trim() || !l.expiry || !(Number(l.qty) >= 1)) return "missing";
    const c = checkLine({ condition: l.condition, expiry: l.expiry }, today);
    return c.ok ? null : c.reason;
  };
  const valid = Boolean(pharmacyId) && lines.every((l) => !lineError(l));
  const set = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const failure = () => {
    if (!state.error) return null;
    const r = REASONS.find((k) => k === apiErrorReason(state.error));
    return r ? t(`errors.${r}`) : generic(state.error);
  };

  async function submit() {
    setShown(true);
    if (!valid) return;
    const claim = await create({
      pharmacyId,
      orderId: orderId || null,
      note: note.trim() || null,
      lines: lines.map((l) => ({
        productId: l.productId,
        batchNo: l.batchNo.trim(),
        expiry: l.expiry,
        qty: Number(l.qty),
        condition: l.condition,
      })),
    })
      .unwrap()
      .catch(() => null);
    if (claim) onDone(claim);
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      {state.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
          {failure()}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          type="search"
          label={t("findPharmacy")}
          value={pq}
          onChange={(e) => setPq(e.target.value)}
        />
        <Select
          label={t("pharmacy")}
          value={pharmacyId}
          placeholder={t("choose")}
          onChange={(e) => {
            setPharmacyId(e.target.value);
            setOrderId("");
          }}
          options={(pharmacies?.items ?? []).map((p) => ({
            value: p.id,
            label: `${p.name} · ${p.territory.code}`,
          }))}
          error={shown && !pharmacyId ? t("required") : undefined}
        />
      </div>
      <Select
        label={t("order")}
        hint={t("orderHint")}
        value={orderId}
        placeholder={t("noOrder")}
        disabled={!pharmacyId}
        onChange={(e) => setOrderId(e.target.value)}
        options={(orders?.items ?? []).map((o) => ({
          value: o.id,
          label: `${o.orderNo} · ${format.dateTime(new Date(o.orderedAt), { dateStyle: "medium" })}`,
        }))}
      />

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-semibold text-slate-900">{t("goods")}</legend>
        {lines.map((l, i) => {
          const err = shown ? lineError(l) : null;
          return (
            <div
              key={i}
              className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-6"
            >
              <div className="sm:col-span-2">
                <Select
                  label={t("product")}
                  value={l.productId}
                  placeholder={t("choose")}
                  onChange={(e) => set(i, { productId: e.target.value })}
                  options={productOptions}
                />
              </div>
              <Input
                label={t("batchNo")}
                value={l.batchNo}
                maxLength={40}
                onChange={(e) => set(i, { batchNo: e.target.value })}
              />
              <Input
                type="date"
                label={t("expiry")}
                value={l.expiry}
                onChange={(e) => set(i, { expiry: e.target.value })}
              />
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                label={t("qty")}
                value={l.qty}
                onChange={(e) => set(i, { qty: e.target.value })}
              />
              <Select
                label={t("condition")}
                value={l.condition}
                onChange={(e) => set(i, { condition: e.target.value as ReturnCondition })}
                options={RETURN_CONDITIONS.map((c) => ({ value: c, label: t(`conditions.${c}`) }))}
              />
              <div className="flex items-center justify-between gap-2 sm:col-span-6">
                <span className="text-xs text-red-700">{err ? t(`lineErrors.${err}`) : ""}</span>
                {lines.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="size-4" aria-hidden />
                    {t("removeLine")}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          disabled={lines.length >= MAX_RETURN_LINES}
          onClick={() => setLines((ls) => [...ls, emptyLine()])}
        >
          <Plus className="size-4" aria-hidden />
          {t("addLine")}
        </Button>
      </fieldset>
      <p className="text-xs text-slate-500">{t("conditionHint")}</p>
      <Input
        label={t("note")}
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="flex justify-end">
        <Button onClick={() => void submit()} loading={state.isLoading}>
          {t("submit")}
        </Button>
      </div>
    </div>
  );
}

"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/ui/num";
import { Select } from "@/components/ui/select";
import { dhakaDate } from "@/lib/dates";
import { amountSchema } from "@/lib/money";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useCreateTargetMutation, useGetTargetOptionsQuery, useUpdateTargetMutation } from "../api";
import { EVEN_WEIGHTS, MONTHS, splitTarget } from "../rules";
import { TARGET_TYPES, type TargetDto, type TargetType } from "../schema";

type Split = "even" | "custom";

/**
 * Create a target (type, year, territory, product, annual figures) or edit its figures. The month
 * split is previewed with the same rule the server uses.
 */
export function TargetForm(props: {
  target?: TargetDto;
  defaults: { year: number; type: TargetType };
  onClose: () => void;
}) {
  const t = useTranslations("targets");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const generic = useApiErrorMessage();
  const editing = props.target;
  const { data: options } = useGetTargetOptionsQuery();
  const [type, setType] = useState<TargetType>(editing?.type ?? props.defaults.type);
  const [year, setYear] = useState(String(editing?.year ?? props.defaults.year));
  const [territoryId, setTerritoryId] = useState(editing?.territory.id ?? "");
  const [productId, setProductId] = useState(editing?.product?.id ?? "");
  const [annualValue, setAnnualValue] = useState(editing?.annualValue ?? "");
  const [annualQty, setAnnualQty] = useState(
    editing?.annualQty === null || editing?.annualQty === undefined
      ? ""
      : String(editing.annualQty),
  );
  const [split, setSplit] = useState<Split>(editing && !editing.even ? "custom" : "even");
  const [weights, setWeights] = useState<string[]>(
    (editing && !editing.even ? editing.weights : EVEN_WEIGHTS).map(String),
  );
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [create, creating] = useCreateTargetMutation();
  const [update, updating] = useUpdateTargetMutation();
  const error = creating.error ?? updating.error;
  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const monthName = (m: number) =>
    format.dateTime(new Date(Date.UTC(2026, m - 1, 15)), { month: "short", timeZone: "UTC" });

  const valueOk = amountSchema.safeParse(annualValue.trim());
  const qty = annualQty.trim() === "" ? null : Number(annualQty);
  const qtyOk = qty === null || (Number.isInteger(qty) && qty >= 0);
  const w = split === "even" ? [...EVEN_WEIGHTS] : weights.map((x) => Number(x || "0"));
  const weightsOk =
    w.every((x) => Number.isFinite(x) && x >= 0 && x <= 1000) && w.some((x) => x > 0);
  // Same split as the server, so what is shown is what is saved.
  const preview = (() => {
    if (!valueOk.success || !qtyOk || !weightsOk) return null;
    try {
      return splitTarget({
        annualValue: valueOk.data,
        annualQty: productId ? qty : null,
        weights: w,
      });
    } catch {
      return null;
    }
  })();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = {
      territoryId: !editing && !territoryId,
      annualValue: !valueOk.success,
      annualQty: !qtyOk,
      weights: !weightsOk,
    };
    setErrors(next);
    if (Object.values(next).some(Boolean) || !valueOk.success) return;
    const figures = {
      annualValue: valueOk.data,
      annualQty: productId ? qty : null,
      weights: w,
    };
    const res = editing
      ? await update({ id: editing.id, ...figures })
      : await create({
          type,
          year: Number(year),
          territoryId,
          productId: productId || null,
          ...figures,
        });
    if ("data" in res) props.onClose();
  };

  const reason = apiErrorReason(error);
  const yearNow = Number(dhakaDate(new Date()).slice(0, 4));
  return (
    <Modal
      open
      size="lg"
      title={editing ? t("editTitle") : t("newTitle")}
      onClose={props.onClose}
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose}>
            {tCommon("cancel")}
          </Button>
          <Button
            type="submit"
            form="target-form"
            loading={creating.isLoading || updating.isLoading}
          >
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="target-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {reason === "duplicate" ? t("errors.duplicate") : generic(error)}
          </p>
        ) : null}
        {editing ? (
          <p className="text-sm text-slate-700">
            {t(`types.${editing.type}`)} · {format.number(editing.year, { useGrouping: false })} ·{" "}
            {editing.territory.code} {editing.territory.name} ·{" "}
            {editing.product?.name ?? t("allProducts")}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label={t("type")}
              value={type}
              onChange={(e) => setType(e.target.value as TargetType)}
              options={TARGET_TYPES.map((v) => ({ value: v, label: t(`types.${v}`) }))}
            />
            <Select
              label={t("year")}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              options={[yearNow - 1, yearNow, yearNow + 1].map((y) => ({
                value: String(y),
                label: format.number(y, { useGrouping: false }),
              }))}
            />
            <Select
              label={t("territory")}
              value={territoryId}
              placeholder={t("chooseTerritory")}
              onChange={(e) => setTerritoryId(e.target.value)}
              options={(options?.territories ?? []).map((o) => ({
                value: o.id,
                label: `${o.code} · ${o.name}`,
              }))}
              error={errors.territoryId ? t("errors.territory") : undefined}
            />
            <Select
              label={t("product")}
              value={productId}
              placeholder={t("allProducts")}
              onChange={(e) => {
                setProductId(e.target.value);
                if (!e.target.value) setAnnualQty("");
              }}
              options={(options?.products ?? []).map((o) => ({
                value: o.id,
                label: `${o.code} · ${o.name}`,
              }))}
              hint={t("productHint")}
            />
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            inputMode="decimal"
            label={t("annualValue")}
            value={annualValue}
            onChange={(e) => setAnnualValue(e.target.value)}
            error={errors.annualValue ? t("errors.value") : undefined}
          />
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            label={t("annualQty")}
            hint={productId ? t("annualQtyHint") : t("qtyNeedsProduct")}
            disabled={!productId}
            value={annualQty}
            onChange={(e) => setAnnualQty(e.target.value)}
            error={errors.annualQty ? t("errors.qty") : undefined}
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-slate-900">{t("split")}</legend>
          <div className="flex gap-4 text-sm">
            {(["even", "custom"] as const).map((s) => (
              <label key={s} className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="split"
                  checked={split === s}
                  onChange={() => setSplit(s)}
                  className="accent-brand-600 size-4"
                />
                {t(`splits.${s}`)}
              </label>
            ))}
          </div>
          {split === "custom" && (
            <>
              <p className="text-xs text-slate-500">{t("weightsHint")}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {MONTHS.map((m, i) => (
                  <Input
                    key={m}
                    inputMode="decimal"
                    label={monthName(m)}
                    value={weights[i]}
                    onChange={(e) =>
                      setWeights((ws) => ws.map((x, k) => (k === i ? e.target.value : x)))
                    }
                  />
                ))}
              </div>
            </>
          )}
          {errors.weights && <p className="text-sm text-red-700">{t("errors.weights")}</p>}
        </fieldset>
        {preview && (
          <div className="grid grid-cols-3 gap-x-4 gap-y-1 rounded-md bg-slate-50 p-3 text-xs sm:grid-cols-4">
            {preview.map((m) => (
              <div key={m.month} className="flex justify-between gap-2">
                <span className="text-slate-500">{monthName(m.month)}</span>
                <span className="tabular-nums">
                  {money(m.value)}
                  {m.qty !== null && (
                    <>
                      {" "}
                      · <Num value={m.qty} />
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </form>
    </Modal>
  );
}

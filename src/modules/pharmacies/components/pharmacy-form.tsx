"use client";

import { ArrowLeft, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { LocationField } from "@/components/map/location-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import type { LatLng } from "@/lib/geo";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import {
  useCreatePharmacyMutation,
  useDeletePharmacyMutation,
  useGetPharmacyOptionsQuery,
  useUpdatePharmacyMutation,
} from "../api";
import {
  PHARMACY_STATUSES,
  pharmacyInputSchema,
  type PharmacyDto,
  type PharmacyInput,
  type PharmacyStatus,
} from "../schema";

type Props = { pharmacy?: PharmacyDto; canEdit: boolean; canDelete: boolean; canCredit: boolean };
type Field = "name" | "ownerName" | "phone" | "address" | "territoryId" | "creditLimit" | "pin";
const KNOWN_REASONS = ["out_of_scope", "credit_forbidden", "has_dues"] as const;

export function PharmacyForm({ pharmacy, canEdit, canDelete, canCredit }: Props) {
  const t = useTranslations("pharmaciesPage");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const router = useRouter();
  const errorMessage = useApiErrorMessage();
  const { data: options } = useGetPharmacyOptionsQuery();
  const [create, createState] = useCreatePharmacyMutation();
  const [update, updateState] = useUpdatePharmacyMutation();
  const [remove, removeState] = useDeletePharmacyMutation();
  const { isLoading, error } = pharmacy ? updateState : createState;
  const readOnly = !canEdit;

  const [form, setForm] = useState({
    name: pharmacy?.name ?? "",
    ownerName: pharmacy?.ownerName ?? "",
    phone: pharmacy?.phone ?? "",
    address: pharmacy?.address ?? "",
    territoryId: pharmacy?.territory.id ?? "",
    creditLimit: pharmacy?.creditLimit ?? "0",
    status: (pharmacy?.status ?? "ACTIVE") as PharmacyStatus,
  });
  const [pin, setPin] = useState<LatLng | null>(
    pharmacy ? { lat: pharmacy.lat, lng: pharmacy.lng } : null,
  );
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const territories = options?.territories ?? [];
  // An MPO with one territory gets it preselected.
  const territoryId = form.territoryId || (territories.length === 1 ? territories[0].id : "");
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  /** Translated message: known service reasons first, then the generic one. */
  const failure = (err: unknown) => {
    if (!err) return null;
    const reason = isApiQueryError(err)
      ? (err.data as { details?: { reason?: string } }).details?.reason
      : undefined;
    const known = KNOWN_REASONS.find((r) => r === reason);
    return known ? t(`errors.${known}`) : errorMessage(err);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: PharmacyInput = {
      ...form,
      territoryId,
      lat: pin?.lat ?? Number.NaN,
      lng: pin?.lng ?? Number.NaN,
      // Only users who may change credit terms send them; others keep the stored values.
      creditLimit: canCredit ? form.creditLimit : undefined,
      status: canCredit ? form.status : undefined,
    };
    const parsed = pharmacyInputSchema.safeParse(body);
    if (!parsed.success) {
      const next: Partial<Record<Field, string>> = {};
      for (const { path } of parsed.error.issues) {
        const field = path[0] === "lat" || path[0] === "lng" ? "pin" : (path[0] as Field);
        next[field] = t(`errors.${field}`);
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const result = pharmacy ? await update({ id: pharmacy.id, body }) : await create(body);
    if ("data" in result) router.push("/pharmacies");
  };

  const onDelete = async () => {
    if (!pharmacy) return;
    const result = await remove(pharmacy.id);
    if ("data" in result) router.push("/pharmacies");
  };

  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const title = pharmacy ? (readOnly ? pharmacy.name : t("editTitle")) : t("createTitle");

  return (
    <form onSubmit={submit} className="flex max-w-4xl flex-col gap-6" noValidate>
      <Link
        href="/pharmacies"
        className="inline-flex items-center gap-1 self-start text-sm text-slate-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {tCommon("back")}
      </Link>
      <PageHeader
        title={title}
        actions={
          pharmacy &&
          canDelete && (
            <Button variant="secondary" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" aria-hidden />
              {tCommon("delete")}
            </Button>
          )
        }
      />
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {failure(error)}
        </p>
      )}
      <fieldset
        disabled={readOnly}
        className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2"
      >
        <legend className="sr-only">{t("profile")}</legend>
        <Input
          label={t("name")}
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          error={errors.name}
          maxLength={120}
          required
        />
        <Input
          label={t("ownerName")}
          value={form.ownerName}
          onChange={(e) => set("ownerName", e.target.value)}
          error={errors.ownerName}
          maxLength={120}
        />
        <Input
          type="tel"
          inputMode="tel"
          label={t("phone")}
          // ui-text-ok: the shape of a phone number
          placeholder="01XXXXXXXXX"
          value={form.phone}
          onChange={(e) => set("phone", e.target.value)}
          error={errors.phone}
          maxLength={20}
        />
        <Select
          label={t("territory")}
          value={territoryId}
          onChange={(e) => set("territoryId", e.target.value)}
          placeholder={tCommon("selectPlaceholder")}
          options={territories.map((tr) => ({ value: tr.id, label: `${tr.code} · ${tr.name}` }))}
          error={errors.territoryId}
          hint={options && !territories.length ? t("noTerritories") : undefined}
          required
        />
        <div className="sm:col-span-2">
          <Input
            label={t("address")}
            value={form.address}
            onChange={(e) => set("address", e.target.value)}
            error={errors.address}
            maxLength={300}
          />
        </div>
        <div className="sm:col-span-2">
          <LocationField value={pin} onChange={setPin} readOnly={readOnly} error={errors.pin} />
        </div>
      </fieldset>
      <fieldset
        disabled={readOnly || !canCredit}
        className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3"
      >
        <legend className="sr-only">{t("creditTitle")}</legend>
        <h2 className="text-base font-semibold text-slate-900 sm:col-span-3">{t("creditTitle")}</h2>
        <Input
          label={t("creditLimit")}
          hint={canCredit ? t("creditLimitHint") : t("creditReadOnly")}
          inputMode="decimal"
          value={form.creditLimit}
          onChange={(e) => set("creditLimit", e.target.value.replace(/[^\d.]/g, ""))}
          error={errors.creditLimit}
          maxLength={15}
        />
        <Select
          label={t("status")}
          hint={t(`statusHints.${form.status}`)}
          value={form.status}
          onChange={(e) => set("status", e.target.value)}
          options={PHARMACY_STATUSES.map((s) => ({ value: s, label: t(`statuses.${s}`) }))}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-slate-700">{t("dueAmount")}</span>
          <span className="flex h-10 items-center text-sm font-semibold text-slate-900">
            {money(pharmacy?.dueAmount ?? "0")}
          </span>
          <span className="text-sm text-slate-500">{t("dueHint")}</span>
        </div>
      </fieldset>
      {!readOnly && (
        <div className="flex gap-2">
          <Button type="submit" size="lg" loading={isLoading}>
            {tCommon("save")}
          </Button>
          <Link
            href="/pharmacies"
            className="inline-flex h-12 items-center px-4 text-sm text-slate-700 hover:underline"
          >
            {tCommon("cancel")}
          </Link>
        </div>
      )}
      {confirmDelete && pharmacy && (
        <Modal
          open
          size="sm"
          onClose={() => setConfirmDelete(false)}
          title={t("deleteTitle")}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                {tCommon("cancel")}
              </Button>
              <Button variant="danger" onClick={onDelete} loading={removeState.isLoading}>
                {tCommon("delete")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-sm">
            {removeState.error && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
                {failure(removeState.error)}
              </p>
            )}
            <p className="text-slate-700">{t("deleteConfirm", { name: pharmacy.name })}</p>
          </div>
        </Modal>
      )}
    </form>
  );
}

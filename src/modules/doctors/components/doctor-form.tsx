"use client";

import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import {
  useCreateDoctorMutation,
  useDeleteDoctorMutation,
  useGetDoctorOptionsQuery,
  useUpdateDoctorMutation,
} from "../api";
import {
  DOCTOR_CLASSES,
  MAX_CHAMBERS,
  doctorInputSchema,
  type DoctorClass,
  type DoctorDto,
  type DoctorInput,
} from "../schema";
import { ChamberEditor, type ChamberErrors, type ChamberForm } from "./chamber-editor";

type Props = { doctor?: DoctorDto; canEdit: boolean; canDelete: boolean };
type TopField =
  "name" | "specialty" | "degree" | "doctorClass" | "territoryId" | "birthday" | "anniversary";
type Errors = Partial<Record<TopField | "chambers", string>> & {
  chamber?: Record<number, ChamberErrors>;
};

let keySeq = 0;
const newChamber = (): ChamberForm => ({
  key: `new-${++keySeq}`,
  name: "",
  address: "",
  pin: null,
  hours: [],
});

export function DoctorForm({ doctor, canEdit, canDelete }: Props) {
  const t = useTranslations("doctorsPage");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const errorMessage = useApiErrorMessage();
  const { data: options } = useGetDoctorOptionsQuery();
  const [create, createState] = useCreateDoctorMutation();
  const [update, updateState] = useUpdateDoctorMutation();
  const [remove, removeState] = useDeleteDoctorMutation();
  const { isLoading, error } = doctor ? updateState : createState;
  const readOnly = !canEdit;

  const [form, setForm] = useState({
    name: doctor?.name ?? "",
    specialty: doctor?.specialty ?? "",
    degree: doctor?.degree ?? "",
    doctorClass: (doctor?.doctorClass ?? "") as DoctorClass | "",
    territoryId: doctor?.territory.id ?? "",
    birthday: doctor?.birthday ?? "",
    anniversary: doctor?.anniversary ?? "",
  });
  const [chambers, setChambers] = useState<ChamberForm[]>(() =>
    doctor
      ? doctor.chambers.map((c) => ({ ...c, key: c.id, pin: { lat: c.lat, lng: c.lng } }))
      : [newChamber()],
  );
  const [errors, setErrors] = useState<Errors>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  // An MPO with one territory gets it preselected.
  const territories = options?.territories ?? [];
  const territoryId = form.territoryId || (territories.length === 1 ? territories[0].id : "");
  const set = (key: TopField, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const outOfScope =
    isApiQueryError(error) &&
    (error.data as { details?: { reason?: string } }).details?.reason === "out_of_scope";

  const body = (): DoctorInput => ({
    ...form,
    territoryId,
    doctorClass: form.doctorClass as DoctorClass,
    chambers: chambers.map((c) => ({
      id: c.id,
      name: c.name,
      address: c.address,
      // NaN fails validation, which reports "place a pin".
      lat: c.pin?.lat ?? Number.NaN,
      lng: c.pin?.lng ?? Number.NaN,
      hours: c.hours,
    })),
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const input = body();
    const parsed = doctorInputSchema.safeParse(input);
    if (!parsed.success) {
      const next: Errors = { chamber: {} };
      for (const { path } of parsed.error.issues) {
        const [field, index, sub] = path;
        if (field === "chambers" && typeof index === "number") {
          const ce = (next.chamber![index] ??= {});
          if (sub === "name") ce.name = t("errors.chamberName");
          if (sub === "lat" || sub === "lng") ce.pin = t("errors.pin");
          if (sub === "hours") ce.hours = t("errors.hours");
        } else if (field === "chambers") next.chambers = t("errors.chambers");
        else if (typeof field === "string")
          next[field as TopField] = t(`errors.${field as TopField}`);
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const result = doctor ? await update({ id: doctor.id, body: input }) : await create(input);
    if ("data" in result) router.push("/doctors");
  };

  const onDelete = async () => {
    if (!doctor) return;
    const result = await remove(doctor.id);
    if ("data" in result) router.push("/doctors");
  };

  const title = doctor ? (readOnly ? doctor.name : t("editTitle")) : t("createTitle");
  return (
    <form onSubmit={submit} className="flex max-w-4xl flex-col gap-6" noValidate>
      <Link
        href="/doctors"
        className="inline-flex items-center gap-1 self-start text-sm text-slate-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {tCommon("back")}
      </Link>
      <PageHeader
        title={title}
        actions={
          doctor &&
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
          {outOfScope ? t("errors.outOfScope") : errorMessage(error)}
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
          label={t("degree")}
          placeholder={t("degreePlaceholder")}
          value={form.degree}
          onChange={(e) => set("degree", e.target.value)}
          error={errors.degree}
          maxLength={160}
          required
        />
        <Input
          label={t("specialty")}
          list="doctor-specialties"
          value={form.specialty}
          onChange={(e) => set("specialty", e.target.value)}
          error={errors.specialty}
          maxLength={80}
          required
        />
        <datalist id="doctor-specialties">
          {options?.specialties.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <Select
          label={t("class")}
          hint={t("classHint")}
          value={form.doctorClass}
          onChange={(e) => set("doctorClass", e.target.value)}
          placeholder={tCommon("selectPlaceholder")}
          options={DOCTOR_CLASSES.map((c) => ({ value: c, label: t("classLabel", { class: c }) }))}
          error={errors.doctorClass}
          required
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
        <div className="grid grid-cols-2 gap-4">
          <Input
            type="date"
            label={t("birthday")}
            value={form.birthday}
            onChange={(e) => set("birthday", e.target.value)}
            error={errors.birthday}
          />
          <Input
            type="date"
            label={t("anniversary")}
            value={form.anniversary}
            onChange={(e) => set("anniversary", e.target.value)}
            error={errors.anniversary}
          />
        </div>
      </fieldset>
      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold text-slate-900">{t("chambers")}</h2>
        {errors.chambers && <p className="text-sm text-red-600">{errors.chambers}</p>}
        {chambers.map((c, i) => (
          <ChamberEditor
            key={c.key}
            index={i}
            chamber={c}
            errors={errors.chamber?.[i]}
            readOnly={readOnly}
            canRemove={chambers.length > 1}
            onChange={(next) => setChambers((list) => list.map((x, j) => (j === i ? next : x)))}
            onRemove={() => setChambers((list) => list.filter((_, j) => j !== i))}
          />
        ))}
        {!readOnly && chambers.length < MAX_CHAMBERS && (
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => setChambers((l) => [...l, newChamber()])}
          >
            <Plus className="size-4" aria-hidden />
            {t("addChamber")}
          </Button>
        )}
      </section>
      {!readOnly && (
        <div className="flex gap-2">
          <Button type="submit" size="lg" loading={isLoading}>
            {tCommon("save")}
          </Button>
          <Link
            href="/doctors"
            className="inline-flex h-12 items-center px-4 text-sm text-slate-700 hover:underline"
          >
            {tCommon("cancel")}
          </Link>
        </div>
      )}
      {confirmDelete && doctor && (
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
                {errorMessage(removeState.error)}
              </p>
            )}
            <p className="text-slate-700">{t("deleteConfirm", { name: doctor.name })}</p>
          </div>
        </Modal>
      )}
    </form>
  );
}

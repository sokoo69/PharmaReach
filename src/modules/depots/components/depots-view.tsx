"use client";

import { MapPin, Pencil, Plus, Search, Trash2, UserMinus, UserPlus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState, type FormEvent } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import {
  useAssignToDepotMutation,
  useCreateDepotMutation,
  useDeleteDepotMutation,
  useEndDepotAssignmentMutation,
  useGetDepotOptionsQuery,
  useSetDepotCoverageMutation,
  useListDepotsQuery,
  useUpdateDepotMutation,
} from "../api";
import { depotInputSchema, type DepotDto } from "../schema";

const REASONS = [
  "code_taken",
  "depot_in_use",
  "already_assigned",
  "start_before_current",
  "node_taken",
] as const;

function useFailure() {
  const t = useTranslations("depotsPage");
  const generic = useApiErrorMessage();
  return (err: unknown) => {
    if (!err) return null;
    const known = REASONS.find((r) => r === apiErrorReason(err));
    return known ? t(`errors.${known}`) : generic(err);
  };
}

/** Depots with their staff. Depot Managers see only their own depot. */
export function DepotsView({ canManage }: { canManage: boolean }) {
  const t = useTranslations("depotsPage");
  const tCommon = useTranslations("common");
  const failure = useFailure();
  const { data, error } = useListDepotsQuery({});
  const [editing, setEditing] = useState<DepotDto | "new" | null>(null);
  const [staffOf, setStaffOf] = useState<DepotDto | null>(null);
  const [coverageOf, setCoverageOf] = useState<DepotDto | null>(null);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          canManage && (
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" aria-hidden />
              {t("newDepot")}
            </Button>
          )
        }
      />
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {failure(error)}
        </p>
      ) : !data ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : data.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {canManage ? t("empty") : t("noDepot")}
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.map((d) => (
            <li
              key={d.id}
              className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm"
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono text-slate-500">{d.code}</span> {d.name}
                  </p>
                  <p className="text-slate-600">
                    {[d.address, d.phone].filter(Boolean).join(" · ") || "—"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t("distributorCount", { count: d.distributorCount })}
                  </p>
                </div>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setEditing(d)}
                    aria-label={t("edit", { name: d.name })}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-600">{t("staff")}:</span>
                {d.staff.length === 0 ? (
                  <span className="text-amber-700">{t("noStaff")}</span>
                ) : (
                  d.staff.map((s) => (
                    <span key={s.assignmentId} className="rounded bg-slate-100 px-2 py-0.5">
                      {s.user.name}
                    </span>
                  ))
                )}
                {canManage && (
                  <Button variant="secondary" size="sm" onClick={() => setStaffOf(d)}>
                    <UserPlus className="size-4" aria-hidden />
                    {t("manageStaff")}
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-600">{t("coverage")}:</span>
                {d.coverage.length === 0 ? (
                  <span className="text-amber-700">{t("noCoverage")}</span>
                ) : (
                  d.coverage.map((n) => (
                    <span key={n.id} className="rounded bg-slate-100 px-2 py-0.5">
                      {n.name}
                    </span>
                  ))
                )}
                {canManage && (
                  <Button variant="secondary" size="sm" onClick={() => setCoverageOf(d)}>
                    <MapPin className="size-4" aria-hidden />
                    {t("manageCoverage")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <DepotModal depot={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}
      {staffOf && (
        <StaffModal
          depot={data?.find((d) => d.id === staffOf.id) ?? staffOf}
          onClose={() => setStaffOf(null)}
        />
      )}
      {coverageOf && <CoverageModal depot={coverageOf} onClose={() => setCoverageOf(null)} />}
    </div>
  );
}

/** Org units whose pharmacies order from this depot (a unit covers its whole subtree). */
function CoverageModal({ depot, onClose }: { depot: DepotDto; onClose: () => void }) {
  const t = useTranslations("depotsPage");
  const tCommon = useTranslations("common");
  const tType = useTranslations("orgPage.types");
  const failure = useFailure();
  const { data: options } = useGetDepotOptionsQuery();
  const [save, state] = useSetDepotCoverageMutation();
  const [picked, setPicked] = useState(() => new Set(depot.coverage.map((n) => n.id)));
  const [q, setQ] = useState("");
  const nodes = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (options?.nodes ?? []).filter(
      (n) => !term || `${n.code} ${n.name}`.toLowerCase().includes(term),
    );
  }, [options, q]);
  const toggle = (id: string, on: boolean) =>
    setPicked((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={t("coverageTitle", { name: depot.name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button
            loading={state.isLoading}
            onClick={() =>
              void save({ id: depot.id, nodeIds: [...picked] })
                .unwrap()
                .then(onClose, () => undefined)
            }
          >
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-slate-600">{t("coverageHint")}</p>
        {state.error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {failure(state.error)}
          </p>
        )}
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={t("searchUnits")}
            placeholder={t("searchUnits")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-9"
          />
        </div>
        {!options ? (
          <p className="text-slate-500">{tCommon("loading")}</p>
        ) : (
          <ul className="flex max-h-[50vh] flex-col divide-y divide-slate-100 overflow-y-auto">
            {nodes.map((n) => {
              const other = n.depotId !== null && n.depotId !== depot.id;
              return (
                <li key={n.id} className="py-2">
                  <Checkbox
                    checked={picked.has(n.id)}
                    disabled={other}
                    onChange={(e) => toggle(n.id, e.target.checked)}
                    label={
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{n.name}</span>
                        <span className="font-mono text-xs text-slate-500">{n.code}</span>
                        <span className="text-xs text-slate-500">
                          {tType(n.type as "TERRITORY")}
                        </span>
                        {other && <span className="text-xs text-amber-700">{t("otherDepot")}</span>}
                      </span>
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function DepotModal({ depot, onClose }: { depot: DepotDto | null; onClose: () => void }) {
  const t = useTranslations("depotsPage");
  const tCommon = useTranslations("common");
  const failure = useFailure();
  const [create, createState] = useCreateDepotMutation();
  const [update, updateState] = useUpdateDepotMutation();
  const [remove, removeState] = useDeleteDepotMutation();
  const state = depot ? updateState : createState;
  const [form, setForm] = useState({
    code: depot?.code ?? "",
    name: depot?.name ?? "",
    address: depot?.address ?? "",
    phone: depot?.phone ?? "",
  });
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = depotInputSchema.safeParse(form);
    if (!parsed.success) {
      setInvalid(new Set(parsed.error.issues.map((i) => String(i.path[0]))));
      return;
    }
    setInvalid(new Set());
    const res = depot ? await update({ id: depot.id, body: form }) : await create(form);
    if ("data" in res) onClose();
  };
  const field = (key: keyof typeof form, label: string, extra: object = {}) => (
    <Input
      label={label}
      value={form[key]}
      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      error={invalid.has(key) ? t(`invalid.${key}`) : undefined}
      {...extra}
    />
  );
  return (
    <Modal
      open
      onClose={onClose}
      title={depot ? t("editTitle") : t("newDepot")}
      footer={
        <>
          {depot && (
            <Button
              variant="danger"
              className="mr-auto"
              loading={removeState.isLoading}
              onClick={async () => {
                if (!window.confirm(t("deleteConfirm", { name: depot.name }))) return;
                const res = await remove(depot.id);
                if ("data" in res) onClose();
              }}
            >
              <Trash2 className="size-4" aria-hidden />
              {tCommon("delete")}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="depot-form" loading={state.isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="depot-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {(state.error || removeState.error) && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {failure(state.error ?? removeState.error)}
          </p>
        )}
        {field("code", t("code"), { maxLength: 20, hint: t("codeHint") })}
        {field("name", t("name"), { maxLength: 120 })}
        {field("address", t("address"), { maxLength: 300 })}
        {field("phone", t("phone"), { inputMode: "tel", maxLength: 20 })}
      </form>
    </Modal>
  );
}

function StaffModal({ depot, onClose }: { depot: DepotDto; onClose: () => void }) {
  const t = useTranslations("depotsPage");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const failure = useFailure();
  const { data: options } = useGetDepotOptionsQuery();
  const [assign, assignState] = useAssignToDepotMutation();
  const [end, endState] = useEndDepotAssignmentMutation();
  const [userId, setUserId] = useState("");
  const [startDate, setStartDate] = useState(dhakaDate(new Date()));
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <Modal
      open
      onClose={onClose}
      title={t("staffTitle", { name: depot.name })}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {tCommon("close")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        {(assignState.error || endState.error) && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {failure(assignState.error ?? endState.error)}
          </p>
        )}
        {depot.staff.length === 0 ? (
          <p className="text-slate-500">{t("noStaff")}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {depot.staff.map((s) => (
              <li key={s.assignmentId} className="flex items-center gap-2 px-3 py-2">
                <div className="flex-1">
                  <p className="font-medium text-slate-900">{s.user.name}</p>
                  <p className="text-xs text-slate-500">{t("since", { date: day(s.startDate) })}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  loading={endState.isLoading && endState.originalArgs === s.assignmentId}
                  onClick={() => {
                    if (window.confirm(t("endConfirm", { name: s.user.name })))
                      void end(s.assignmentId);
                  }}
                >
                  <UserMinus className="size-4" aria-hidden />
                  {t("endAssignment")}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex flex-col gap-3 rounded-md bg-slate-50 p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!userId) return;
            const res = await assign({ id: depot.id, body: { userId, startDate } });
            if ("data" in res) setUserId("");
          }}
        >
          <p className="font-medium text-slate-900">{t("assignTitle")}</p>
          <p className="text-xs text-slate-600">{t("assignHint")}</p>
          <Select
            label={t("person")}
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder={tCommon("selectPlaceholder")}
            options={(options?.users ?? []).map((u) => ({
              value: u.id,
              label: u.phone ? `${u.name} · ${u.phone}` : u.name,
            }))}
          />
          <Input
            type="date"
            label={t("startDate")}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Button type="submit" loading={assignState.isLoading} disabled={!userId || !startDate}>
            {t("assign")}
          </Button>
        </form>
      </div>
    </Modal>
  );
}

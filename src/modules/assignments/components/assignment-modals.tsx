"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { addDays, dhakaDate, isIsoDay } from "@/lib/dates";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { useListOrgNodesQuery } from "@/modules/org/api";
import { useAssignMutation, useEndAssignmentMutation } from "../api";
import { ASSIGNABLE_TYPES, type AssignmentDto, type AssignmentKind } from "../schema";

const REASONS = [
  "before_current",
  "overlap",
  "same_node",
  "user_disabled",
  "node_type",
  "no_open",
  "retry",
] as const;
type Reason = (typeof REASONS)[number];

/** Translated message for an assignment error: known service reasons first, then the generic one. */
function useAssignmentError() {
  const t = useTranslations("assignments");
  const generic = useApiErrorMessage();
  return (error: unknown): string | null => {
    if (!error) return null;
    const reason = isApiQueryError(error)
      ? (error.data as { details?: { reason?: string } }).details?.reason
      : undefined;
    return REASONS.includes(reason as Reason) ? t(`errors.${reason as Reason}`) : generic(error);
  };
}

function Footer({
  onClose,
  form,
  loading,
}: {
  onClose: () => void;
  form: string;
  loading: boolean;
}) {
  const tCommon = useTranslations("common");
  return (
    <>
      <Button variant="ghost" onClick={onClose}>
        {tCommon("cancel")}
      </Button>
      <Button type="submit" form={form} loading={loading}>
        {tCommon("save")}
      </Button>
    </>
  );
}

const Alert = ({ children }: { children: string | null }) =>
  children ? (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {children}
    </p>
  ) : null;

/** First assignment, or a transfer when `open` is set (closes it on the chosen day). */
export function AssignModal({
  userId,
  kind,
  open,
  onClose,
}: {
  userId: string;
  kind: AssignmentKind;
  open: AssignmentDto | null;
  onClose: () => void;
}) {
  const t = useTranslations("assignments");
  const tOrg = useTranslations("orgPage");
  const errorText = useAssignmentError();
  const { data: nodes = [], isLoading: nodesLoading } = useListOrgNodesQuery();
  const [assign, { isLoading, error }] = useAssignMutation();
  const [nodeId, setNodeId] = useState("");
  const [startDate, setStartDate] = useState(dhakaDate(new Date()));
  const [errors, setErrors] = useState<{ nodeId?: string; startDate?: string }>({});

  const options = nodes
    .filter((n) => ASSIGNABLE_TYPES[kind].includes(n.type) && n.id !== open?.node.id)
    .map((n) => ({
      value: n.id,
      label: `${kind === "MANAGER" ? `${tOrg(`types.${n.type}`)} · ` : ""}${n.code} · ${n.name}`,
    }));
  const minDate = open ? addDays(open.startDate, 1) : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!nodeId) next.nodeId = t("errors.unit");
    if (!isIsoDay(startDate) || (minDate && startDate < minDate)) {
      next.startDate = t(open ? "errors.before_current" : "errors.date");
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    const result = await assign({ userId, body: { kind, nodeId, startDate } });
    if ("data" in result) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t(open ? `${kind}.transferTitle` : `${kind}.assignTitle`)}
      footer={<Footer onClose={onClose} form="assign-form" loading={isLoading} />}
    >
      <form id="assign-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Alert>{errorText(error)}</Alert>
        {open && (
          <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            {t("transferFrom", { unit: `${open.node.code} · ${open.node.name}` })}
          </p>
        )}
        <Select
          label={t("unit")}
          value={nodeId}
          onChange={(e) => setNodeId(e.target.value)}
          placeholder={nodesLoading ? undefined : t("chooseUnit")}
          options={options}
          error={errors.nodeId}
          hint={!nodesLoading && !options.length ? t("noUnits") : undefined}
          required
        />
        <Input
          type="date"
          label={open ? t("transferDate") : t("startDate")}
          hint={open ? t("transferHint") : undefined}
          value={startDate}
          min={minDate}
          onChange={(e) => setStartDate(e.target.value)}
          error={errors.startDate}
          required
        />
      </form>
    </Modal>
  );
}

/** Ends the open assignment. The user picks the last day; the API takes the exclusive end day. */
export function EndAssignmentModal({
  userId,
  open,
  onClose,
}: {
  userId: string;
  open: AssignmentDto;
  onClose: () => void;
}) {
  const t = useTranslations("assignments");
  const errorText = useAssignmentError();
  const [end, { isLoading, error }] = useEndAssignmentMutation();
  const [lastDay, setLastDay] = useState(dhakaDate(new Date()));
  const [dateError, setDateError] = useState<string>();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isIsoDay(lastDay) || lastDay < open.startDate) {
      setDateError(t("errors.before_current"));
      return;
    }
    setDateError(undefined);
    const result = await end({ userId, body: { kind: open.kind, endDate: addDays(lastDay, 1) } });
    if ("data" in result) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={t(`${open.kind}.endTitle`)}
      footer={<Footer onClose={onClose} form="end-form" loading={isLoading} />}
    >
      <form id="end-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Alert>{errorText(error)}</Alert>
        <p className="text-sm text-slate-700">
          {t("endBody", { unit: `${open.node.code} · ${open.node.name}` })}
        </p>
        <Input
          type="date"
          label={t("lastDay")}
          value={lastDay}
          min={open.startDate}
          onChange={(e) => setLastDay(e.target.value)}
          error={dateError}
          required
        />
      </form>
    </Modal>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/cn";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";

const REASONS = [
  "already_frozen",
  "already_open",
  "already_paid",
  "future_day",
  "future_month",
  "month_not_over",
  "no_result",
  "no_rule",
  "not_calculated",
  "not_frozen",
  "open_disputes",
  "own_proposal",
  "own_request",
  "pending_exists",
  "period_frozen",
  "reason_required",
  "wrong_status",
] as const;
type Reason = (typeof REASONS)[number];

/** Server error → incentive-specific message when the reason is known. */
export function useIncentiveError() {
  const t = useTranslations("incentives.errors");
  const generic = useApiErrorMessage();
  return (error: unknown) => {
    const reason = apiErrorReason(error);
    return REASONS.includes(reason as Reason) ? t(reason as Reason) : generic(error);
  };
}

export function ErrorNote({ error }: { error: unknown }) {
  const message = useIncentiveError();
  if (!error) return null;
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {message(error)}
    </p>
  );
}

/** Modal asking for a note (reason / comment) before a confirmed action. */
export function NoteDialog({
  title,
  label,
  submitLabel,
  minLength = 0,
  danger,
  loading,
  error,
  intro,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  submitLabel: string;
  /** 0 = optional note. */
  minLength?: number;
  danger?: boolean;
  loading?: boolean;
  error?: unknown;
  intro?: ReactNode;
  onSubmit: (note: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("incentives");
  const tCommon = useTranslations("common");
  const [note, setNote] = useState("");
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    if (note.trim().length < minLength) return setInvalid(true);
    onSubmit(note.trim());
  };
  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button variant={danger ? "danger" : "primary"} loading={loading} onClick={submit}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        {intro}
        <ErrorNote error={error} />
        <label className="flex flex-col gap-1.5">
          <span className="font-medium text-slate-700">{label}</span>
          <textarea
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setInvalid(false);
            }}
            maxLength={300}
            rows={4}
            aria-invalid={invalid || undefined}
            className={cn(
              "focus:outline-brand-600 rounded-md border px-3 py-2 text-sm focus:outline-2",
              invalid ? "border-red-500" : "border-slate-300",
            )}
          />
          {invalid && (
            <span className="text-red-600">{t("errors.noteMin", { min: minLength })}</span>
          )}
        </label>
      </div>
    </Modal>
  );
}

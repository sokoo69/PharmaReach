"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { dhakaDate } from "@/lib/dates";
import { usePayIncentivePeriodMutation } from "@/modules/incentives/api";
import { ErrorNote } from "@/modules/incentives/components/note-dialog";

/** Records that a frozen month was paid: payment day and reference. Cannot be undone. */
export function PayoutDialog({
  month,
  monthName,
  people,
  total,
  onClose,
}: {
  month: string;
  monthName: string;
  people: number;
  total: string;
  onClose: () => void;
}) {
  const t = useTranslations("accounts");
  const tCommon = useTranslations("common");
  const today = dhakaDate(new Date());
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [pay, { isLoading, error }] = usePayIncentivePeriodMutation();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reference.trim().length < 2) return setInvalid(true);
    const res = await pay({ month, paidOn, reference: reference.trim() });
    if (!("error" in res)) onClose();
  };
  return (
    <Modal
      open
      title={t("payTitle", { month: monthName })}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="payout" loading={isLoading}>
            {t("markPaid")}
          </Button>
        </>
      }
    >
      <form id="payout" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-slate-700">{t("payHelp", { total, people })}</p>
        <ErrorNote error={error} />
        <Input
          type="date"
          label={t("paidOnLabel")}
          max={today}
          value={paidOn}
          onChange={(e) => e.target.value && setPaidOn(e.target.value)}
        />
        <Input
          label={t("reference")}
          maxLength={100}
          value={reference}
          onChange={(e) => {
            setReference(e.target.value);
            setInvalid(false);
          }}
          error={invalid ? t("referenceInvalid") : undefined}
        />
      </form>
    </Modal>
  );
}

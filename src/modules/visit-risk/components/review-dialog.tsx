"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useReviewVisitMutation } from "../api";
import { MIN_NOTE, type VisitRiskDto } from "../schema";

/** Says what the decision does, and takes the note (needed for a fake visit: the MPO reads it). */
export function ReviewDialog({
  risk,
  outcome,
  onClose,
}: {
  risk: VisitRiskDto;
  outcome: "GENUINE" | "FAKE";
  onClose: () => void;
}) {
  const t = useTranslations("visitRisk.dialog");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const noteId = useId();
  const [note, setNote] = useState("");
  const [review, { isLoading, error }] = useReviewVisitMutation();
  const fake = outcome === "FAKE";
  const short = fake && note.trim().length < MIN_NOTE;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (short) return;
    const res = await review({ id: risk.id, body: { outcome, note } });
    if (!res.error) onClose();
  };

  return (
    <Modal open onClose={onClose} title={t(`title.${outcome}`)}>
      <form onSubmit={submit} className="flex flex-col gap-4 text-sm">
        <p className="text-slate-700">
          {t(`effect.${outcome}`, { name: risk.visit.mpo.name, place: risk.visit.target.name })}
        </p>
        <div className="flex flex-col gap-1">
          <label htmlFor={noteId} className="font-medium text-slate-700">
            {t(fake ? "noteRequired" : "noteOptional")}
          </label>
          <textarea
            id={noteId}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={500}
            required={fake}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        {error && (
          <p role="alert" className="text-red-700">
            {apiErrorReason(error) === "changed" ? t("changed") : errorMessage(error)}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button
            type="submit"
            variant={fake ? "danger" : "primary"}
            loading={isLoading}
            disabled={short || isLoading}
          >
            {t(`confirm.${outcome}`)}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

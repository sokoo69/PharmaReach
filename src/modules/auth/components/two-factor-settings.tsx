"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import {
  confirmTwoFactorSetupAction,
  disableTwoFactorAction,
  regenerateBackupCodesAction,
  startTwoFactorSetupAction,
} from "../security-actions";
import type { ManageError } from "../service/two-factor";

type Setup = { qrDataUrl: string; secret: string };
type Dialog = "disable" | "regenerate" | null;

function ErrorText({ error }: { error: ManageError | null }) {
  const t = useTranslations("security.twoFactor.errors");
  if (!error) return null;
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {t(error)}
    </p>
  );
}

function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations("security.twoFactor");
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="font-medium text-slate-900">{t("backupTitle")}</h3>
        <p className="mt-1 text-sm text-slate-600">{t("backupHint")}</p>
      </div>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-4 font-mono text-sm sm:grid-cols-3">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <Button onClick={onDone} className="self-start">
        {t("done")}
      </Button>
    </div>
  );
}

export function TwoFactorSettings({
  enabled,
  backupCodesLeft,
}: {
  enabled: boolean;
  backupCodesLeft: number;
}) {
  const t = useTranslations("security.twoFactor");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [error, setError] = useState<ManageError | null>(null);

  const finish = () => {
    setCodes(null);
    setSetup(null);
    router.refresh();
  };

  const start = () =>
    startTransition(async () => {
      setError(null);
      const result = await startTwoFactorSetupAction();
      if (result.ok) setSetup(result.value);
      else setError(result.error);
    });

  const submitCode = (e: FormEvent<HTMLFormElement>, kind: "confirm" | Exclude<Dialog, null>) => {
    e.preventDefault();
    const code = new FormData(e.currentTarget).get("code");
    startTransition(async () => {
      setError(null);
      if (kind === "disable") {
        const result = await disableTwoFactorAction(code);
        if (!result.ok) return setError(result.error);
        setDialog(null);
        return finish();
      }
      const result =
        kind === "confirm"
          ? await confirmTwoFactorSetupAction(code)
          : await regenerateBackupCodesAction(code);
      if (!result.ok) return setError(result.error);
      setDialog(null);
      setSetup(null);
      setCodes(result.value);
    });
  };

  if (codes) return <BackupCodes codes={codes} onDone={finish} />;

  if (setup) {
    return (
      <form onSubmit={(e) => submitCode(e, "confirm")} className="flex max-w-md flex-col gap-4">
        <p className="text-sm text-slate-600">{t("scanQr")}</p>
        <Image
          src={setup.qrDataUrl}
          alt=""
          width={224}
          height={224}
          unoptimized
          className="rounded-lg border border-slate-200"
        />
        <div>
          <p className="text-sm text-slate-600">{t("manualKey")}</p>
          <code className="mt-1 block rounded bg-slate-100 px-2 py-1 text-sm break-all">
            {setup.secret}
          </code>
        </div>
        <ErrorText error={error} />
        <Input
          name="code"
          label={t("confirmCode")}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          autoFocus
        />
        <div className="flex gap-2">
          <Button type="submit" loading={pending}>
            {t("confirm")}
          </Button>
          <Button variant="ghost" onClick={() => setSetup(null)}>
            {tCommon("cancel")}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        <span
          className={
            enabled
              ? "bg-brand-50 text-brand-700 rounded-full px-2 py-0.5 font-medium"
              : "rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600"
          }
        >
          {enabled ? t("statusOn") : t("statusOff")}
        </span>
        {enabled && (
          <span className="ml-3 text-slate-600">
            {t("backupRemaining", { count: backupCodesLeft })}
          </span>
        )}
      </p>
      {!dialog && <ErrorText error={error} />}
      {enabled ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => (setError(null), setDialog("regenerate"))}>
            {t("regenerate")}
          </Button>
          <Button variant="danger" onClick={() => (setError(null), setDialog("disable"))}>
            {t("disable")}
          </Button>
        </div>
      ) : (
        <Button onClick={start} loading={pending} className="self-start">
          {t("enable")}
        </Button>
      )}

      <Modal
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog === "disable" ? t("disable") : t("regenerate")}
        size="sm"
      >
        {dialog && (
          <form onSubmit={(e) => submitCode(e, dialog)} className="flex flex-col gap-4">
            <p className="text-sm text-slate-600">
              {dialog === "disable" ? t("disableHint") : t("regenerateHint")}
            </p>
            <ErrorText error={error} />
            <Input
              name="code"
              label={t("codeLabel")}
              autoComplete="one-time-code"
              maxLength={dialog === "disable" ? 9 : 6}
              required
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDialog(null)}>
                {tCommon("cancel")}
              </Button>
              <Button
                type="submit"
                variant={dialog === "disable" ? "danger" : "primary"}
                loading={pending}
              >
                {tCommon("confirm")}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

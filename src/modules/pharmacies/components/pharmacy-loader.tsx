"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useGetPharmacyQuery } from "../api";
import { PharmacyForm } from "./pharmacy-form";

type Props = { id: string; canEdit: boolean; canDelete: boolean; canCredit: boolean };

/** Loads one pharmacy (scoped on the server: out-of-territory ones are "not found"). */
export function PharmacyLoader({ id, ...permissions }: Props) {
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data, error } = useGetPharmacyQuery(id);

  if (data) return <PharmacyForm key={data.id} pharmacy={data} {...permissions} />;
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/pharmacies"
        className="inline-flex items-center gap-1 text-sm text-slate-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {tCommon("back")}
      </Link>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      )}
    </div>
  );
}

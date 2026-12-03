"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useGetDoctorQuery } from "../api";
import { DoctorSampleHistory } from "@/modules/samples/components/doctor-sample-history";
import { DoctorForm } from "./doctor-form";

/** Loads one doctor (scoped on the server: out-of-territory doctors are "not found"). */
export function DoctorLoader({
  id,
  canEdit,
  canDelete,
}: {
  id: string;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data, error } = useGetDoctorQuery(id);

  if (data)
    return (
      <div className="flex flex-col gap-6">
        <DoctorForm key={data.id} doctor={data} canEdit={canEdit} canDelete={canDelete} />
        <DoctorSampleHistory doctorId={data.id} />
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/doctors"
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

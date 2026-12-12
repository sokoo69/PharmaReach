"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useSetPromotionMutation } from "@/modules/products/api";
import { promotionSchema } from "@/modules/products/schema";
import { useApiErrorMessage } from "@/store/use-api-error";
import type { MarketingProduct } from "../schema";

/** Focus flag and literature link of one product. */
export function PromotionDialog({
  product,
  onClose,
}: {
  product: MarketingProduct;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [isFocus, setIsFocus] = useState(product.isFocus);
  const [url, setUrl] = useState(product.literatureUrl ?? "");
  const [invalid, setInvalid] = useState(false);
  const [save, { isLoading, error }] = useSetPromotionMutation();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { isFocus, literatureUrl: url.trim() };
    if (!promotionSchema.safeParse(body).success) return setInvalid(true);
    const res = await save({ id: product.id, body });
    if (!("error" in res)) onClose();
  };
  return (
    <Modal
      open
      title={t("editTitle", { name: product.name })}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="promotion" loading={isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="promotion" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage(error)}
          </p>
        )}
        <Checkbox
          label={t("isFocus")}
          checked={isFocus}
          onChange={(e) => setIsFocus(e.target.checked)}
        />
        <Input
          type="url"
          label={t("url")}
          hint={t("urlHint")}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setInvalid(false);
          }}
          error={invalid ? t("urlInvalid") : undefined}
        />
      </form>
    </Modal>
  );
}

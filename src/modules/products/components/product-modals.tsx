"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import {
  useCreateProductMutation,
  useDeleteProductMutation,
  useUpdateProductMutation,
} from "../api";
import { productInputSchema, type ProductDto } from "../schema";

type FieldErrors = Partial<Record<"code" | "name" | "price" | "literatureUrl", string>>;
const ERROR_KEY = {
  code: "errors.code",
  name: "errors.name",
  price: "errors.price",
  literatureUrl: "errors.literatureUrl",
} as const;

const Alert = ({ children }: { children: string | null }) =>
  children ? (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {children}
    </p>
  ) : null;

/** Create (no product) or edit. */
export function ProductFormModal({
  product,
  onClose,
}: {
  product?: ProductDto;
  onClose: () => void;
}) {
  const t = useTranslations("productsPage");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [create, createState] = useCreateProductMutation();
  const [update, updateState] = useUpdateProductMutation();
  const { isLoading, error } = product ? updateState : createState;
  const [form, setForm] = useState({
    code: product?.code ?? "",
    name: product?.name ?? "",
    price: product?.price ?? "",
    isFocus: product?.isFocus ?? false,
    literatureUrl: product?.literatureUrl ?? "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});

  const codeTaken =
    isApiQueryError(error) &&
    (error.data as { details?: { reason?: string } }).details?.reason === "code_taken";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = productInputSchema.safeParse(form);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof FieldErrors;
        if (field in ERROR_KEY) next[field] = t(ERROR_KEY[field]);
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const result = product ? await update({ id: product.id, body: form }) : await create(form);
    if ("data" in result) onClose();
  };

  const set = (key: "code" | "name" | "price" | "literatureUrl", value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  return (
    <Modal
      open
      onClose={onClose}
      title={product ? t("editTitle") : t("createTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="product-form" loading={isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Alert>{error && !codeTaken ? errorMessage(error) : null}</Alert>
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Input
            label={t("code")}
            value={form.code}
            onChange={(e) => set("code", e.target.value.toUpperCase())}
            error={errors.code ?? (codeTaken ? t("errors.codeTaken") : undefined)}
            maxLength={20}
            className="font-mono"
            required
            autoFocus
          />
          <Input
            label={t("name")}
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            error={errors.name}
            maxLength={120}
            required
          />
        </div>
        <Input
          label={t("price")}
          hint={t("priceHint")}
          inputMode="decimal"
          value={form.price}
          onChange={(e) => set("price", e.target.value.replace(/[^\d.]/g, ""))}
          error={errors.price}
          maxLength={13}
          required
        />
        <Input
          type="url"
          label={t("literatureUrl")}
          hint={t("literatureHint")}
          // ui-text-ok: how a link starts
          placeholder="https://"
          value={form.literatureUrl}
          onChange={(e) => set("literatureUrl", e.target.value)}
          error={errors.literatureUrl}
          maxLength={500}
        />
        <Checkbox
          label={t("focus")}
          hint={t("focusHint")}
          checked={form.isFocus}
          onChange={(e) => setForm((f) => ({ ...f, isFocus: e.target.checked }))}
        />
      </form>
    </Modal>
  );
}

export function DeleteProductModal({
  product,
  onClose,
}: {
  product: ProductDto;
  onClose: () => void;
}) {
  const t = useTranslations("productsPage");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [remove, { isLoading, error }] = useDeleteProductMutation();

  const confirm = async () => {
    const result = await remove(product.id);
    if ("data" in result) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={t("deleteTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button variant="danger" onClick={confirm} loading={isLoading}>
            {tCommon("delete")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <Alert>{error ? errorMessage(error) : null}</Alert>
        <p className="text-slate-700">
          {t("deleteConfirm", { name: `${product.code} · ${product.name}` })}
        </p>
      </div>
    </Modal>
  );
}

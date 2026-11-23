"use client";

import { Download, ExternalLink, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListProductsQuery } from "../api";
import { PRODUCT_FOCUS_FILTERS, type ProductDto } from "../schema";
import { DeleteProductModal, ProductFormModal } from "./product-modals";

const PAGE_SIZE = 20;
type Focus = (typeof PRODUCT_FOCUS_FILTERS)[number];

export function ProductsView({ canManage }: { canManage: boolean }) {
  const t = useTranslations("productsPage");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState<Focus | "">("");
  const [page, setPage] = useState(1);
  /** null = closed, "new" = create, else the product being edited. */
  const [form, setForm] = useState<ProductDto | "new" | null>(null);
  const [deleting, setDeleting] = useState<ProductDto | null>(null);

  // Debounce search; a new search starts at page 1.
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isFetching, error } = useListProductsQuery({
    page,
    pageSize: PAGE_SIZE,
    q: q || undefined,
    focus: focus || undefined,
  });

  const exportHref = `/api/v1/products/export?${new URLSearchParams({
    ...(q && { q }),
    ...(focus && { focus }),
  })}`;

  const columns: Column<ProductDto>[] = [
    {
      key: "code",
      header: t("code"),
      cell: (p) => <span className="font-mono text-slate-600">{p.code}</span>,
    },
    {
      key: "name",
      header: t("name"),
      cell: (p) => (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-900">{p.name}</span>
          {p.isFocus && (
            <Badge tone="brand">
              <Star className="mr-1 size-3" aria-hidden />
              {t("focus")}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "price",
      header: t("price"),
      align: "right",
      // Display only; the value stays a Decimal string everywhere else.
      cell: (p) => format.number(Number(p.price), { style: "currency", currency: "BDT" }),
    },
    {
      key: "literature",
      header: t("literature"),
      cell: (p) =>
        p.literatureUrl ? (
          <a
            href={p.literatureUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-700 inline-flex items-center gap-1 hover:underline"
          >
            {t("open")}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
  ];
  if (canManage) {
    columns.push({
      key: "actions",
      header: <span className="sr-only">{t("actions")}</span>,
      align: "right",
      cell: (p) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setForm(p)}
            aria-label={`${tCommon("edit")} ${p.name}`}
          >
            <Pencil className="size-4" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDeleting(p)}
            aria-label={`${tCommon("delete")} ${p.name}`}
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </div>
      ),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <>
            <a href={exportHref} className={buttonClasses({ variant: "secondary" })} download>
              <Download className="size-4" aria-hidden />
              {t("export")}
            </a>
            {canManage && (
              <Button onClick={() => setForm("new")}>
                <Plus className="size-4" aria-hidden />
                {t("newProduct")}
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={t("searchPlaceholder")}
            placeholder={t("searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="w-full sm:w-48">
          <Select
            aria-label={t("focusFilter")}
            value={focus}
            onChange={(e) => {
              setFocus(e.target.value as Focus | "");
              setPage(1);
            }}
            placeholder={t("allProducts")}
            options={PRODUCT_FOCUS_FILTERS.map((f) => ({ value: f, label: t(`filter.${f}`) }))}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : (
        <>
          <Table
            columns={columns}
            rows={data?.items ?? []}
            getRowKey={(p) => p.id}
            loading={isFetching && !data}
            caption={t("title")}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={data?.meta.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
      {form && (
        <ProductFormModal
          product={form === "new" ? undefined : form}
          onClose={() => setForm(null)}
        />
      )}
      {deleting && <DeleteProductModal product={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

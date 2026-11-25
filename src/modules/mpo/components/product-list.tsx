"use client";

import { Search, Star } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { useOfflineProducts } from "@/lib/offline/hooks";

/** Offline price list (saved in IndexedDB). Focus products come first. */
export function ProductList() {
  const t = useTranslations("mpo");
  const format = useFormatter();
  const { data: products, loading } = useOfflineProducts();
  const [q, setQ] = useState("");

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (products ?? [])
      .filter((p) => !term || `${p.code} ${p.name}`.toLowerCase().includes(term))
      .sort((a, b) => Number(b.isFocus) - Number(a.isFocus) || a.name.localeCompare(b.name));
  }, [products, q]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
          aria-hidden
        />
        <Input
          type="search"
          aria-label={t("searchProducts")}
          placeholder={t("searchProducts")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-12 pl-9 text-base"
        />
      </div>
      {loading ? null : !products?.length ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {t("noSavedProducts")}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {shown.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
              {p.isFocus ? (
                <Star
                  className="size-4 shrink-0 fill-amber-400 text-amber-500"
                  aria-label={t("focusProduct")}
                />
              ) : (
                <span className="size-4 shrink-0" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{p.name}</p>
                <p className="font-mono text-xs text-slate-500">{p.code}</p>
              </div>
              <span className="shrink-0 font-semibold text-slate-900">
                {/* Display only; prices stay decimal strings. */}
                {format.number(Number(p.price), { style: "currency", currency: "BDT" })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

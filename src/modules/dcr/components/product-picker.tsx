"use client";

import { Search, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useOfflineProducts } from "@/lib/offline/hooks";
import { MAX_REPORT_PRODUCTS } from "../schema";

/** Pick the products discussed (from the saved price list, so it works with weak signal). */
export function ProductPicker({
  selected,
  onToggle,
  onClose,
}: {
  selected: ReadonlySet<string>;
  onToggle: (product: { id: string; code: string; name: string }, on: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations("dcrReport");
  const { data: products } = useOfflineProducts();
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (products ?? [])
      .filter((p) => !term || `${p.code} ${p.name}`.toLowerCase().includes(term))
      .sort((a, b) => Number(b.isFocus) - Number(a.isFocus) || a.name.localeCompare(b.name));
  }, [products, q]);
  const full = selected.size >= MAX_REPORT_PRODUCTS;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={t("pickProducts", { count: selected.size })}
      footer={<Button onClick={onClose}>{t("done")}</Button>}
    >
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
            autoFocus
          />
        </div>
        {!products?.length ? (
          <p className="py-6 text-center text-sm text-slate-500">{t("noProducts")}</p>
        ) : (
          <ul className="flex max-h-[60vh] flex-col divide-y divide-slate-100 overflow-y-auto">
            {shown.map((p) => {
              const on = selected.has(p.id);
              return (
                <li key={p.id} className="py-2.5">
                  <Checkbox
                    checked={on}
                    disabled={!on && full}
                    onChange={(e) => onToggle(p, e.target.checked)}
                    label={
                      <span className="flex items-center gap-2">
                        {p.isFocus && (
                          <Star
                            className="size-3.5 fill-amber-400 text-amber-500"
                            aria-label={t("focus")}
                          />
                        )}
                        <span className="font-medium">{p.name}</span>
                        <span className="font-mono text-xs text-slate-500">{p.code}</span>
                      </span>
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}

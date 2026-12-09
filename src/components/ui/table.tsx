import { useTranslations } from "next-intl";
import type { Key, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
};

export type TableProps<T> = {
  columns: readonly Column<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => Key;
  caption?: ReactNode;
  loading?: boolean;
  emptyMessage?: ReactNode;
  onRowClick?: (row: T) => void;
  /** Totals row rendered in <tfoot> with the same cells. */
  footer?: T | null;
  className?: string;
};

const ALIGN = { left: "text-left", right: "text-right", center: "text-center" } as const;

export function Table<T>({
  columns,
  rows,
  getRowKey,
  caption,
  loading = false,
  emptyMessage,
  onRowClick,
  footer,
  className,
}: TableProps<T>) {
  const t = useTranslations("common");
  const status = loading ? t("loading") : rows.length === 0 ? (emptyMessage ?? t("noData")) : null;

  return (
    <div className={cn("overflow-x-auto rounded-lg border border-slate-200 bg-white", className)}>
      <table className="w-full min-w-max border-collapse text-sm" aria-busy={loading || undefined}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="bg-slate-50">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  "border-b border-slate-200 px-4 py-3 font-medium text-slate-600",
                  ALIGN[c.align ?? "left"],
                  c.className,
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {status !== null ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center text-slate-500">
                {status}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={getRowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "border-b border-slate-100 last:border-0",
                  onRowClick && "cursor-pointer hover:bg-slate-50",
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "px-4 py-3 text-slate-800",
                      ALIGN[c.align ?? "left"],
                      c.className,
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {footer && status === null && (
          <tfoot className="bg-slate-50 font-semibold">
            <tr className="border-t border-slate-200">
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn("px-4 py-3 text-slate-900", ALIGN[c.align ?? "left"], c.className)}
                >
                  {c.cell(footer)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

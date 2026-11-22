"use client";

import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type CheckboxProps = Omit<ComponentProps<"input">, "type"> & {
  label?: ReactNode;
  hint?: ReactNode;
  /** Shows a dash: some but not all children are selected. */
  indeterminate?: boolean;
};

export function Checkbox({
  label,
  hint,
  indeterminate = false,
  className,
  disabled,
  ...props
}: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <label
      className={cn(
        "flex items-start gap-2.5 text-sm",
        disabled ? "cursor-not-allowed text-slate-400" : "cursor-pointer text-slate-800",
        className,
      )}
      title={typeof hint === "string" ? hint : undefined}
    >
      <input
        ref={ref}
        type="checkbox"
        disabled={disabled}
        className="accent-brand-600 mt-0.5 size-4 shrink-0 rounded border-slate-300"
        {...props}
      />
      {label && <span>{label}</span>}
    </label>
  );
}

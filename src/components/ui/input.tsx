"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { toLatinDigits, toNumberText } from "@/lib/digits";
import { controlClass, describedBy, Field } from "./field";

export type InputProps = ComponentProps<"input"> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
};

const DIGIT_MODES: readonly (string | undefined)[] = ["numeric", "decimal", "tel"];

/**
 * Number and phone fields also take Bangla digits, kept as 0-9. A browser number field drops them,
 * so type="number" is a text field with a number keypad here.
 */
export function Input({
  id,
  label,
  hint,
  error,
  className,
  type,
  inputMode,
  onChange,
  ...props
}: InputProps) {
  const isNumber = type === "number";
  const mode = inputMode ?? (isNumber ? "decimal" : type === "tel" ? "tel" : undefined);
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <Field id={inputId} label={label} hint={hint} error={error}>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, error, hint)}
        className={cn(controlClass, error ? "border-red-500" : "border-slate-300", className)}
        {...props}
        type={isNumber ? "text" : type}
        inputMode={mode}
        onChange={(e) => {
          if (DIGIT_MODES.includes(mode)) {
            const clean = (isNumber ? toNumberText : toLatinDigits)(e.target.value);
            if (clean !== e.target.value) e.target.value = clean;
          }
          onChange?.(e);
        }}
      />
    </Field>
  );
}

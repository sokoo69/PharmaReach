import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { controlClass, describedBy, Field } from "./field";

export type InputProps = ComponentProps<"input"> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
};

export function Input({ id, label, hint, error, className, ...props }: InputProps) {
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
      />
    </Field>
  );
}

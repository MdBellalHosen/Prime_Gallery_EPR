"use client";

import { useTranslations } from "next-intl";
import { useId, type ComponentProps, type ReactNode } from "react";
import type { ErrorKey } from "@/modules/system/result";
import { cn } from "@/lib/utils";

const control =
  "min-h-11 w-full rounded-control border border-input bg-surface px-3 placeholder:text-muted aria-invalid:border-danger disabled:opacity-60";

type Shared = { label: ReactNode; hint?: ReactNode; error?: ErrorKey };

function useField({ hint, error }: Shared) {
  const id = useId();
  const described = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return { id, props: { id, "aria-invalid": error ? true : undefined, "aria-describedby": described } };
}

function Wrap({ id, label, hint, error, children }: Shared & { id: string; children: ReactNode }) {
  const t = useTranslations("errors");
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="animate-shake text-sm font-medium text-danger">
          {t(error)}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-sm text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function TextField({ label, hint, error, className, ...props }: Shared & ComponentProps<"input">) {
  const field = useField({ label, hint, error });
  return (
    <Wrap id={field.id} label={label} hint={hint} error={error}>
      <input className={cn(control, className)} {...field.props} {...props} />
    </Wrap>
  );
}

export function TextArea({ label, hint, error, className, ...props }: Shared & ComponentProps<"textarea">) {
  const field = useField({ label, hint, error });
  return (
    <Wrap id={field.id} label={label} hint={hint} error={error}>
      <textarea className={cn(control, "py-2.5", className)} {...field.props} {...props} />
    </Wrap>
  );
}

export function SelectField({ label, hint, error, className, ...props }: Shared & ComponentProps<"select">) {
  const field = useField({ label, hint, error });
  return (
    <Wrap id={field.id} label={label} hint={hint} error={error}>
      <select className={cn(control, className)} {...field.props} {...props} />
    </Wrap>
  );
}

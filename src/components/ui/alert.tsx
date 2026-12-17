"use client";

import { useTranslations } from "next-intl";
import type { ErrorKey } from "@/modules/system/result";

export function ErrorAlert({ error }: { error: ErrorKey | null | undefined }) {
  const t = useTranslations("errors");
  if (!error) return null;
  return (
    <p role="alert" className="animate-shake rounded-control border border-danger px-3 py-2 font-medium text-danger">
      {t(error)}
    </p>
  );
}

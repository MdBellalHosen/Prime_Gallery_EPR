"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Shows a number to report, never code or queries (PRD section 11). The details are in the server log. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("crash");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 p-6">
      <h1 className="text-[28px] leading-tight font-bold">{t("title")}</h1>
      <p>{t("body")}</p>
      {error.digest && <p className="text-2xl font-bold tabular-nums">{error.digest}</p>}
      <Button variant="primary" onClick={reset}>
        {t("retry")}
      </Button>
    </main>
  );
}

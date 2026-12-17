import { ChevronLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";

export async function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages < 2) return null;
  const [t, locale] = await Promise.all([getTranslations("list"), getLocale()]);
  return (
    <div className="flex items-center justify-end gap-3">
      {page > 1 && (
        <Link href={href(page - 1)} aria-label={t("previous")} className={buttonVariants({ size: "icon" })}>
          <ChevronLeft size={20} aria-hidden />
        </Link>
      )}
      <span className="tabular-nums">{t("page", { page: formatNumber(page, locale), pages: formatNumber(pages, locale) })}</span>
      {page < pages && (
        <Link href={href(page + 1)} aria-label={t("next")} className={buttonVariants({ size: "icon" })}>
          <ChevronRight size={20} aria-hidden />
        </Link>
      )}
    </div>
  );
}

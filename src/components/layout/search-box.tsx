import { Search, X } from "lucide-react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

/** A search for pages without a delete list. `keep` are other choices in the address that stay. */
export async function SearchBox({ q, label, path, keep = {} }: { q: string; label: string; path: string; keep?: Record<string, string> }) {
  const t = await getTranslations("list");
  const rest = new URLSearchParams(keep);
  return (
    <form role="search" action={path} className="flex max-w-xl flex-[1_1_280px] gap-2">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input
        key={q}
        type="search"
        name="q"
        defaultValue={q}
        aria-label={label}
        placeholder={label}
        className="min-h-11 w-full rounded-control border border-input bg-surface px-3 placeholder:text-muted"
      />
      <button type="submit" aria-label={t("search")} className={buttonVariants({ size: "icon", className: "shrink-0" })}>
        <Search size={20} aria-hidden />
      </button>
      {q && (
        <Link href={rest.size ? `${path}?${rest}` : path} aria-label={t("clear")} className={buttonVariants({ size: "icon", className: "shrink-0" })}>
          <X size={20} aria-hidden />
        </Link>
      )}
    </form>
  );
}

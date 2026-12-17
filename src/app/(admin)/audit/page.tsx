import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { AuditLine } from "@/components/audit-line";
import { NoAccess, Page } from "@/components/layout/page";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatDateTime, formatNumber } from "@/lib/format";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import type messages from "@/messages/en.json";
import { can, isPermission } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";

type FieldKey = keyof typeof messages.auditField;

async function Details({ value, seesCost }: { value: Prisma.JsonValue; seesCost: boolean }) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const [t, tp, locale] = await Promise.all([getTranslations("auditField"), getTranslations("permission"), getLocale()]);
  const show = (v: unknown): string => {
    if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "–";
    if (Array.isArray(v)) return v.map((x) => (isPermission(x) ? tp(x) : String(x))).join(", ");
    if (typeof v === "boolean") return t(v ? "yes" : "no");
    if (typeof v === "number") return formatNumber(v, locale);
    return String(v);
  };
  const entries = Object.entries(value).filter(([key]) => seesCost || key !== "purchasePrice");
  return entries.map(([key, v]) => (
    <p key={key} className="max-w-md break-words">
      <span className="text-muted">{t.has(key as FieldKey) ? t(key as FieldKey) : key}</span> {show(v)}
    </p>
  ));
}

export default async function AuditPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!can(actor, "audit.view")) return <NoAccess />;
  const seesCost = can(actor, "cost.view");
  const [t, tl, locale, search] = await Promise.all([
    getTranslations("audit"),
    getTranslations("list"),
    getLocale(),
    readSearch(searchParams),
  ]);
  const text = { contains: search.q, mode: "insensitive" as const };
  const where: Prisma.AuditLogWhereInput = search.q ? { OR: [{ actorName: text }, { label: text }] } : {};
  const total = await db.auditLog.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const entries = await db.auditLog.findMany({ where, orderBy: { id: "desc" }, skip, take });
  const n = (value: number) => formatNumber(value, locale);
  const href = (p: number) => `/audit?${new URLSearchParams({ ...(search.q && { q: search.q }), page: String(p) })}`;

  return (
    <Page title={t("title")} intro={t("intro")}>
      <form role="search" className="flex gap-2">
        <input
          key={search.q}
          type="search"
          name="q"
          defaultValue={search.q}
          aria-label={t("search")}
          placeholder={t("search")}
          className="min-h-11 w-full max-w-md rounded-control border border-input bg-surface px-3 placeholder:text-muted"
        />
        <button type="submit" aria-label={tl("search")} className={buttonVariants({ size: "icon", className: "shrink-0" })}>
          <Search size={20} aria-hidden />
        </button>
      </form>
      <div className="overflow-x-auto rounded-card bg-surface">
        {entries.length ? (
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-muted [&>th]:border-b [&>th]:border-line [&>th]:px-4 [&>th]:py-3 [&>th]:font-medium">
                <th scope="col">{t("when")}</th>
                <th scope="col">{t("what")}</th>
                <th scope="col">{t("from")}</th>
                <th scope="col">{t("to")}</th>
                <th scope="col">{t("device")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr
                  key={entry.id}
                  className="align-top [&>td]:border-b [&>td]:border-line [&>td]:px-4 [&>td]:py-3 last:[&>td]:border-b-0"
                >
                  <td className="whitespace-nowrap tabular-nums">{formatDateTime(entry.at, locale)}</td>
                  <td className="min-w-52">
                    <AuditLine entry={entry} />
                  </td>
                  <td>
                    <Details value={entry.before} seesCost={seesCost} />
                  </td>
                  <td>
                    <Details value={entry.after} seesCost={seesCost} />
                  </td>
                  <td className="whitespace-nowrap text-muted tabular-nums">{entry.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-6 py-12 text-center text-muted">{search.q ? tl("noMatch", { q: search.q }) : t("empty")}</p>
        )}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-3">
          {page > 1 && (
            <Link href={href(page - 1)} aria-label={tl("previous")} className={buttonVariants({ size: "icon" })}>
              <ChevronLeft size={20} aria-hidden />
            </Link>
          )}
          <span className="tabular-nums">{tl("page", { page: n(page), pages: n(pages) })}</span>
          {page < pages && (
            <Link href={href(page + 1)} aria-label={tl("next")} className={buttonVariants({ size: "icon" })}>
              <ChevronRight size={20} aria-hidden />
            </Link>
          )}
        </div>
      )}
    </Page>
  );
}

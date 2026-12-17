import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { formatDateTime, formatNumber } from "@/lib/format";
import { nameOf } from "@/lib/names";

export const movementParts = {
  location: true,
  variant: { include: { size: true, articleColour: { include: { colour: true, article: true } } } },
} satisfies Prisma.StockMovementInclude;
type Row = Prisma.StockMovementGetPayload<{ include: typeof movementParts }>;

/** The stock ledger. Costs are not part of it, so every stock keeper can read it. */
export async function MovementTable({ rows, withShoe }: { rows: Row[]; withShoe: boolean }) {
  const [t, tm, ts, locale] = await Promise.all([
    getTranslations("stock"),
    getTranslations("movement"),
    getTranslations("pairStatus"),
    getLocale(),
  ]);
  if (!rows.length) return <p className="py-6 text-center text-muted">{t("movesEmpty")}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0">
        <thead>
          <tr className="text-left text-muted [&>th]:border-b [&>th]:border-line [&>th]:py-2.5 [&>th]:pr-4 [&>th]:font-medium">
            <th scope="col">{t("when")}</th>
            <th scope="col">{t("shoe")}</th>
            <th scope="col">{t("what")}</th>
            <th scope="col">{t("rack")}</th>
            <th scope="col" className="text-right">
              {t("pairs")}
            </th>
            <th scope="col">{t("who")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const { article, colour } = m.variant.articleColour;
            return (
              <tr key={m.id} className="align-top [&>td]:border-b [&>td]:border-line [&>td]:py-2.5 [&>td]:pr-4 last:[&>td]:border-b-0">
                <td className="whitespace-nowrap tabular-nums">{formatDateTime(m.at, locale)}</td>
                <td className="min-w-40">
                  {withShoe && (
                    <Link href={`/stock/${article.id}`} className="block font-semibold text-primary underline">
                      {nameOf(article, locale)}
                    </Link>
                  )}
                  {nameOf(colour, locale)} <strong className="tabular-nums">{m.variant.size.label}</strong>
                </td>
                <td className="min-w-40">
                  {tm(m.type)}
                  {m.refLabel && <span className="text-muted"> {m.refLabel}</span>}
                  {m.status !== "available" && <span className="block text-sm text-warning">{ts(m.status)}</span>}
                  {m.note && <span className="block text-sm text-muted">{m.note}</span>}
                </td>
                <td className="whitespace-nowrap">{m.location.code}</td>
                <td className={`text-right text-lg font-bold tabular-nums ${m.pairs > 0 ? "text-success" : "text-danger"}`}>
                  {`${m.pairs > 0 ? "+" : "−"}${formatNumber(Math.abs(m.pairs), locale)}`}
                </td>
                <td className="whitespace-nowrap text-muted">{m.actorName}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LabelSheet } from "@/components/label-sheet";
import { NoAccess, Page } from "@/components/layout/page";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { nameOf } from "@/lib/names";
import { requireActor } from "@/modules/access/session";
import { seesPurchases } from "@/modules/purchasing/access";
import { getShop } from "@/modules/shop/settings";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ delivery?: string | string[] }> };

/** One label for every pair that arrived (PRD CAT-08), for one delivery or the whole purchase. */
export default async function PurchaseLabelsPage({ params, searchParams }: Props) {
  const actor = await requireActor();
  if (!seesPurchases(actor)) return <NoAccess />;
  const [{ id }, { delivery }] = await Promise.all([params, searchParams]);
  const purchase = await db.purchase.findUnique({
    where: { id, deletedAt: null },
    include: {
      lines: {
        where: { variantId: { not: null } },
        orderBy: { sort: "asc" },
        include: {
          receiptLines: { where: { receipt: { undoneAt: null }, ...(typeof delivery === "string" && { receiptId: delivery }) } },
          variant: { include: { size: true, articleColour: { include: { colour: true, article: true } } } },
        },
      },
    },
  });
  if (!purchase) notFound();
  const [t, tp, locale, shop] = await Promise.all([getTranslations("labels"), getTranslations("purchase"), getLocale(), getShop()]);
  const n = (value: number) => formatNumber(value, locale);
  return (
    <Page
      title={tp("labelsTitle", { number: purchase.number })}
      intro={t("intro", { width: n(shop.labelWidth), height: n(shop.labelHeight) })}
      actions={
        <Link href={`/purchases/${id}`} className={buttonVariants()}>
          {tp("back")}
        </Link>
      }
    >
      <LabelSheet
        width={shop.labelWidth}
        height={shop.labelHeight}
        shopName={shop.nameEn}
        items={purchase.lines.flatMap((l) => {
          const pairs = l.receiptLines.reduce((sum, r) => sum + r.pairs, 0);
          if (!pairs) return [];
          const { articleColour, size, barcode, salePrice, id: key } = l.variant!;
          const { article, colour } = articleColour;
          return [
            {
              id: key,
              shoeName: article.nameEn,
              number: article.number,
              colour: nameOf(colour, locale),
              labelColour: colour.nameEn,
              hex: colour.hex,
              size: size.label,
              barcode,
              price: formatMoney(salePrice ?? article.salePrice, "en"),
              pairs,
            },
          ];
        })}
      />
    </Page>
  );
}

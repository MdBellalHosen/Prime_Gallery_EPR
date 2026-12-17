import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { nameOf } from "@/lib/names";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { getShop } from "@/modules/shop/settings";
import { LabelSheet } from "./label-sheet";

export default async function LabelsPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!can(actor, "products.manage")) return <NoAccess />;
  const { id } = await params;
  const article = await db.article.findUnique({
    where: { id, deletedAt: null },
    include: {
      colours: {
        orderBy: { sort: "asc" },
        include: { colour: true, variants: { orderBy: { size: { sort: "asc" } }, include: { size: true, balances: true } } },
      },
    },
  });
  if (!article) notFound();
  const [t, locale, shop] = await Promise.all([getTranslations("labels"), getLocale(), getShop()]);
  const n = (value: number) => formatNumber(value, locale);
  return (
    <Page
      title={t("title", { name: nameOf(article, locale) })}
      intro={t("intro", { width: n(shop.labelWidth), height: n(shop.labelHeight) })}
      actions={
        <Link href={`/shoes/${id}`} className={buttonVariants()}>
          {t("back")}
        </Link>
      }
    >
      <LabelSheet
        width={shop.labelWidth}
        height={shop.labelHeight}
        // Labels are in English, so every cashier, customer and scanner reads the same thing.
        shopName={shop.nameEn}
        shoeName={article.nameEn}
        number={article.number}
        items={article.colours.flatMap((c) =>
          c.variants.map((v) => ({
            id: v.id,
            colour: nameOf(c.colour, locale),
            labelColour: c.colour.nameEn,
            hex: c.colour.hex,
            size: v.size.label,
            barcode: v.barcode,
            price: formatMoney(v.salePrice ?? article.salePrice, "en"),
            pairs: Math.max(0, v.balances.reduce((sum, b) => sum + b.pairs, 0)),
          })),
        )}
      />
    </Page>
  );
}

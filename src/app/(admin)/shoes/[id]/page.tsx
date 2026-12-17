import { Boxes, Copy, Printer } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { nameOf } from "@/lib/names";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { categoryLevel } from "@/modules/inventory/low";
import { formLists } from "../form-data";
import { ShoeForm, type ShoeValues } from "../shoe-form";
import { CodesForm } from "./codes-form";
import { Photos } from "./photos";

export default async function ShoePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!can(actor, "products.manage")) return <NoAccess />;
  const { id } = await params;
  const article = await db.article.findUnique({
    where: { id, deletedAt: null },
    include: {
      category: { include: { parent: true } },
      colours: {
        orderBy: { sort: "asc" },
        include: {
          colour: true,
          images: { orderBy: { sort: "asc" } },
          variants: { orderBy: { size: { sort: "asc" } }, include: { size: true, balances: true } },
        },
      },
    },
  });
  if (!article) notFound();
  const [t, locale, lists] = await Promise.all([
    getTranslations("shoe"),
    getLocale(),
    formLists(actor, { colours: article.colours.map((c) => c.colourId), chart: article.sizeChartId }),
  ]);
  const text = (value: { toString(): string } | null) => value?.toString() ?? "";
  const variants = article.colours.flatMap((c) => c.variants.map((v) => ({ ...v, colour: c.colour })));
  const pairs = (v: (typeof variants)[number]) => v.balances.reduce((sum, b) => sum + b.pairs, 0);

  const shoe: ShoeValues = {
    id,
    number: article.number,
    nameEn: article.nameEn,
    nameBn: text(article.nameBn),
    gender: article.gender,
    categoryId: text(article.categoryId),
    brandId: text(article.brandId),
    sizeChartId: article.sizeChartId,
    materialId: text(article.materialId),
    soleId: text(article.soleId),
    occasionId: text(article.occasionId),
    seasonId: text(article.seasonId),
    heelHeight: text(article.heelHeight),
    // Only added for people who may see cost, so it never reaches another browser.
    ...(lists.seesCost && { purchasePrice: text(article.purchasePrice) }),
    mrp: text(article.mrp),
    salePrice: text(article.salePrice),
    minPrice: text(article.minPrice),
    note: text(article.note),
    active: article.active,
    colourIds: article.colours.map((c) => c.colourId),
    sizeIds: [...new Set(variants.map((v) => v.sizeId))],
    stock: Object.fromEntries(variants.map((v) => [`${v.colour.id}|${v.sizeId}`, pairs(v)])),
  };

  return (
    <Page
      title={nameOf(article, locale)}
      intro={article.number}
      actions={
        <>
          {can(actor, "inventory.manage") && (
            <Link href={`/stock/${id}`} className={buttonVariants()}>
              <Boxes size={18} aria-hidden />
              {t("stockPage")}
            </Link>
          )}
          <Link href={`/shoes/new?copy=${id}`} className={buttonVariants()}>
            <Copy size={18} aria-hidden />
            {t("copy")}
          </Link>
          <Link href={`/shoes/${id}/labels`} className={buttonVariants({ variant: "primary" })}>
            <Printer size={19} aria-hidden />
            {t("labels")}
          </Link>
        </>
      }
    >
      <Photos
        colours={article.colours.map((c) => ({
          id: c.id,
          name: nameOf(c.colour, locale),
          hex: c.colour.hex,
          photos: c.images.map((i) => ({ id: i.id, key: i.key })),
        }))}
        shoeName={nameOf(article, locale)}
      />
      <CodesForm
        // A new article number changes the SKUs, so the boxes start again.
        key={[article.number, ...variants.map((v) => v.id)].join()}
        articleId={id}
        rows={variants.map((v) => ({
          id: v.id,
          colour: nameOf(v.colour, locale),
          hex: v.colour.hex,
          size: v.size.label,
          pairs: pairs(v),
          sku: v.sku,
          barcode: v.barcode,
          salePrice: text(v.salePrice),
          reorderLevel: text(v.reorderLevel),
          level: categoryLevel(article.category),
        }))}
      />
      <ShoeForm lists={lists} shoe={shoe} />
    </Page>
  );
}

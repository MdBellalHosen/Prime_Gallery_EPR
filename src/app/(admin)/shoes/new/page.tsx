import { getLocale, getTranslations } from "next-intl/server";
import { NoAccess, Page } from "@/components/layout/page";
import { db } from "@/lib/db";
import { nameOf } from "@/lib/names";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { formLists } from "../form-data";
import { ShoeForm, type ShoeValues } from "../shoe-form";

export default async function NewShoePage({ searchParams }: { searchParams: Promise<{ copy?: string | string[] }> }) {
  const actor = await requireActor();
  if (!can(actor, "products.manage")) return <NoAccess />;
  const { copy } = await searchParams;
  const [t, locale, lists] = await Promise.all([getTranslations("shoe"), getLocale(), formLists(actor)]);
  const from =
    typeof copy === "string"
      ? await db.article.findUnique({
          where: { id: copy, deletedAt: null },
          include: { colours: { orderBy: { sort: "asc" }, include: { variants: true } } },
        })
      : null;
  const has = (list: { id: string }[], id: string | null) => (id && list.some((x) => x.id === id) ? id : "");
  const chart = from && has(lists.charts, from.sizeChartId);

  // A copy takes everything except the article number, barcodes, photos and stock.
  const shoe: ShoeValues = {
    id: null,
    number: "",
    nameEn: from?.nameEn ?? "",
    nameBn: from?.nameBn ?? "",
    gender: from?.gender ?? "men",
    categoryId: from?.categoryId ?? "",
    brandId: has(lists.brands, from?.brandId ?? null),
    sizeChartId: chart || (lists.charts.find((c) => c.nameEn === "Men") ?? lists.charts[0])?.id || "",
    materialId: from?.materialId ?? "",
    soleId: from?.soleId ?? "",
    occasionId: from?.occasionId ?? "",
    seasonId: from?.seasonId ?? "",
    heelHeight: from?.heelHeight?.toString() ?? "",
    ...(lists.seesCost && { purchasePrice: from?.purchasePrice?.toString() ?? "" }),
    mrp: from?.mrp?.toString() ?? "",
    salePrice: from?.salePrice.toString() ?? "",
    minPrice: from?.minPrice?.toString() ?? "",
    note: from?.note ?? "",
    active: from?.active ?? true,
    colourIds: from?.colours.map((c) => c.colourId).filter((id) => has(lists.colours, id)) ?? [],
    sizeIds: chart ? [...new Set(from.colours.flatMap((c) => c.variants.map((v) => v.sizeId)))] : [],
    stock: {},
  };
  return (
    <Page title={from ? t("copyTitle", { name: nameOf(from, locale) }) : t("newTitle")}>
      <ShoeForm lists={lists} shoe={shoe} />
    </Page>
  );
}

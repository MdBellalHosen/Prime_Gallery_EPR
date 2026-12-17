import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { dayOf } from "@/lib/format";
import { requireActor } from "@/modules/access/session";
import { buys, editsPurchase } from "@/modules/purchasing/access";
import { loadShoes } from "@/modules/purchasing/shoes";
import { loadPurchase } from "@/modules/purchasing/view";
import { purchaseLists } from "../../form-data";
import { PurchaseForm } from "../../purchase-form";

const filled = (amount: { isZero(): boolean; toString(): string }) => (amount.isZero() ? "" : amount.toString());

export default async function EditPurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!buys(actor)) return <NoAccess />;
  const purchase = await loadPurchase((await params).id);
  if (!purchase) notFound();
  if (!editsPurchase(actor, purchase)) return <NoAccess />;
  const known = purchase.shoes.filter((s) => s.articleId);
  const [t, lists, shoes] = await Promise.all([
    getTranslations("purchase"),
    purchaseLists(actor, purchase.supplierId),
    loadShoes({ ids: known.map((s) => s.articleId!) }),
  ]);
  return (
    <Page title={t("editTitle", { number: purchase.number })}>
      <PurchaseForm
        lists={lists}
        purchase={{
          id: purchase.id,
          supplierId: purchase.supplierId,
          date: dayOf(purchase.date),
          reference: purchase.reference ?? "",
          discount: filled(purchase.discount),
          vat: filled(purchase.vat),
          transport: filled(purchase.transport),
          transportInBill: purchase.transportInBill,
          note: purchase.note ?? "",
          shoes: known.flatMap((s) => {
            const shoe = shoes.find((x) => x.id === s.articleId);
            const lines = Object.entries(s.boxes);
            if (!shoe) return [];
            return [{ shoe, cost: lines[0][1].unitCost.toString(), pairs: Object.fromEntries(lines.map(([key, l]) => [key, l.pairs])) }];
          }),
          gone: purchase.lines
            .filter((l) => !l.variantId)
            .map((l) => ({ name: `${l.articleName}, ${l.colourName} ${l.sizeLabel}`, pairs: l.pairs, unitCost: l.unitCost.toString() })),
        }}
      />
    </Page>
  );
}

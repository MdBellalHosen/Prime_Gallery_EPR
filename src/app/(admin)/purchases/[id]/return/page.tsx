import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { dayOf } from "@/lib/format";
import { requireActor } from "@/modules/access/session";
import { sendsBack } from "@/modules/purchasing/access";
import { fromPoisha, toPoisha } from "@/modules/purchasing/math";
import { billOf } from "@/modules/purchasing/sync";
import { loadPurchase } from "@/modules/purchasing/view";
import { ReturnForm, type ReturnShoe } from "./return-form";

export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!sendsBack(actor)) return <NoAccess />;
  const purchase = await loadPurchase((await params).id);
  if (!purchase) notFound();
  const t = await getTranslations("purchase");
  const bill = billOf(purchase);
  const shoes = purchase.shoes.flatMap(({ boxes, ...shoe }): ReturnShoe[] => {
    const open = Object.entries(boxes).filter(([, l]) => l.variantId && l.received > l.returned);
    if (!open.length) return [];
    return [
      {
        ...shoe,
        // What the supplier charged for one pair, with its share of discount and VAT.
        credit: fromPoisha(bill.charged(toPoisha(open[0][1].unitCost))).replace(/\.00$/, ""),
        left: Object.fromEntries(open.map(([key, l]) => [key, { lineId: l.id, pairs: l.received - l.returned }])),
      },
    ];
  });
  return (
    <Page title={t("returnTitle", { number: purchase.number })} intro={`${purchase.supplier.name} · ${t("returnIntro")}`}>
      <ReturnForm purchaseId={purchase.id} shoes={shoes} today={dayOf(new Date())} />
    </Page>
  );
}

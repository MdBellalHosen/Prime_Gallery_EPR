import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { db } from "@/lib/db";
import { requireActor } from "@/modules/access/session";
import { receives } from "@/modules/purchasing/access";
import { loadPurchase, loadRacks } from "@/modules/purchasing/view";
import { ReceiveForm, type ArrivingShoe } from "./receive-form";

export default async function ReceivePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!receives(actor)) return <NoAccess />;
  const purchase = await loadPurchase((await params).id);
  if (!purchase) notFound();
  const [t, racks] = await Promise.all([getTranslations("purchase"), loadRacks()]);
  const shoes: ArrivingShoe[] = [];
  for (const { boxes, articleId, ...shoe } of purchase.shoes) {
    const open = Object.entries(boxes).filter(([, l]) => l.variantId && l.pairs > l.received);
    if (!open.length) continue;
    // New pairs of a shoe go beside the old ones.
    const [home] = await db.stockBalance.groupBy({
      by: ["locationId"],
      where: { pairs: { gt: 0 }, status: "available", location: { deletedAt: null }, variant: { articleColour: { articleId: articleId! } } },
      _sum: { pairs: true },
      orderBy: { _sum: { pairs: "desc" } },
      take: 1,
    });
    // Only numbers of pairs leave the server here. A stock keeper must not receive the costs.
    shoes.push({ ...shoe, rackId: home?.locationId ?? racks[0].id, left: Object.fromEntries(open.map(([key, l]) => [key, { lineId: l.id, pairs: l.pairs - l.received }])) });
  }
  return (
    <Page title={t("receiveTitle", { number: purchase.number })} intro={shoes.length ? `${purchase.supplier.name} · ${t("receiveIntro")}` : purchase.supplier.name}>
      <ReceiveForm
        // After a delivery the rest is shown again from the start.
        key={purchase.receivedPairs}
        purchaseId={purchase.id}
        shoes={shoes}
        racks={racks}
      />
    </Page>
  );
}

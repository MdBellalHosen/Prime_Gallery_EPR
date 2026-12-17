import { NoAccess } from "@/components/layout/page";
import { db } from "@/lib/db";
import { toPoisha } from "@/lib/poisha";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { openShiftOf } from "@/modules/cash/shift";
import type { Method } from "@/modules/purchasing/methods";
import { addsCustomers, takesMoney, usesDrawer, usesPos } from "@/modules/selling/access";
import { findShoes } from "@/modules/selling/find";
import { releaseExpired } from "@/modules/selling/hold";
import type { VatMode } from "@/modules/selling/math";
import { NO_FILTERS } from "@/modules/selling/query";
import { receiptShop } from "@/modules/selling/words";
import { getShop } from "@/modules/shop/settings";
import { PosLoader } from "./pos-loader";

export default async function PosPage() {
  const actor = await requireActor();
  if (!usesPos(actor)) return <NoAccess />;
  await db.$transaction(releaseExpired);
  const live = { deletedAt: null };
  const name = { id: true, nameEn: true, nameBn: true };
  const [shop, first, categories, brands, colours, sizes, people, held, shift] = await Promise.all([
    getShop(),
    findShoes(db, "", NO_FILTERS),
    db.category.findMany({ where: { ...live, parentId: null }, orderBy: { sort: "asc" }, select: { ...name, children: { where: live, orderBy: { sort: "asc" }, select: name } } }),
    db.brand.findMany({ where: live, orderBy: { nameEn: "asc" }, select: name }),
    db.colour.findMany({ where: { ...live, articles: { some: {} } }, orderBy: { nameEn: "asc" }, select: name }),
    db.size.findMany({ where: { variants: { some: {} } }, distinct: ["label"], select: { label: true } }),
    db.user.findMany({ where: { ...live, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.heldBill.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { customer: true } }),
    openShiftOf(db),
  ]);
  return (
    <PosLoader
      first={first}
      setup={{
        actorId: actor.id,
        shop: receiptShop(shop),
        vat: { mode: shop.vatMode as VatMode, rate: toPoisha(shop.vatRate) },
        methods: shop.paymentMethods as Method[],
        referenceMethods: shop.referenceMethods as Method[],
        pairCheck: shop.pairCheck,
        autoPrint: shop.autoPrint,
        categories,
        brands,
        colours,
        sizes: sizes.map((s) => s.label).sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
        people,
        held: held.map((h) => ({
          id: h.id,
          pairs: h.pairs,
          total: h.total.toString(),
          customer: h.customer?.name ?? null,
          note: h.note,
          by: h.actorName,
          until: h.heldUntil.toISOString(),
          late: h.released,
        })),
        drawerOpen: Boolean(shift),
        takesMoney: takesMoney(actor),
        opensDrawer: usesDrawer(actor),
        discounts: can(actor, "discount.apply"),
        belowZero: can(actor, "inventory.negative"),
        addsCustomers: addsCustomers(actor),
      }}
    />
  );
}

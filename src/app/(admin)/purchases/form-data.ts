import "server-only";
import { getLocale } from "next-intl/server";
import { db } from "@/lib/db";
import { dayOf } from "@/lib/format";
import { nameOf } from "@/lib/names";
import { can } from "@/modules/access/permissions";
import type { Actor } from "@/modules/access/session";
import { pays, seesDue } from "@/modules/purchasing/access";
import type { PurchaseLists } from "./purchase-form";

export async function purchaseLists(actor: Actor, keepSupplier?: string): Promise<PurchaseLists> {
  const locale = await getLocale();
  const live = { deletedAt: null };
  const [suppliers, runs, charts] = await Promise.all([
    db.supplier.findMany({ where: { OR: [live, { id: keepSupplier ?? "-" }] }, orderBy: { name: "asc" } }),
    db.sizeRun.findMany({ where: live, include: { lines: true }, orderBy: { createdAt: "asc" } }),
    db.sizeChart.findMany({ where: live, include: { sizes: { orderBy: { sort: "asc" } } }, orderBy: { createdAt: "asc" } }),
  ]);
  return {
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name })),
    cartons: runs.map((r) => ({
      id: r.id,
      name: nameOf(r, locale),
      chartId: r.chartId,
      pairs: Object.fromEntries(r.lines.map((l) => [l.sizeId, l.pairs])),
    })),
    charts: charts.map((c) => ({ id: c.id, name: nameOf(c, locale), sizes: c.sizes.map((s) => ({ id: s.id, label: s.label })) })),
    today: dayOf(new Date()),
    seesDue: seesDue(actor),
    pays: pays(actor),
    receives: can(actor, "inventory.manage"),
    addsCartons: can(actor, "products.manage"),
  };
}

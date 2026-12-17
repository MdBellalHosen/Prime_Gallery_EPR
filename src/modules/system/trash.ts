import type { Tx } from "@/lib/db";
import { can, type Access } from "@/modules/access/permissions";
import { roleTrash, userTrash } from "@/modules/access/trash";
import { articleTrash, attributeTrash, brandTrash, categoryTrash, colourTrash, sizeChartTrash, sizeRunTrash } from "@/modules/catalog/trash";
import { locationTrash } from "@/modules/inventory/trash";
import { purchaseTrash, supplierPaymentTrash, supplierReturnTrash, supplierTrash } from "@/modules/purchasing/trash";
import { MANAGE, TRASH_ENTITIES, type Effects, type Linked, type Plan, type Row, type Scope, type SkipReason, type TrashEntity } from "./trash-rules";

export type TrashActor = Access & { id: string; name: string };
export type Mark = { deletedAt: Date; deleteBatchId: string } | { deletedAt: null; deleteBatchId: null };
/** The area that owns the table decides about all of this. */
export type Candidate = Row & { reason: SkipReason | null; effects?: Effects; linked?: Linked[] };
export type TrashedRow = Row & { batchId: string; blocked: SkipReason | null };

/** Each area tells Trash how its own rows behave. */
export type TrashHandler = {
  /** Rows not in Trash that match, with the reason when one must stay. */
  candidates(tx: Tx, actor: TrashActor, q: string, ids?: string[]): Promise<Candidate[]>;
  /** Rows in Trash. */
  trashed(tx: Tx, actor: TrashActor): Promise<TrashedRow[]>;
  mark(tx: Tx, where: { id: { in: string[] }; deleteBatchId?: string }, data: Mark, actor: TrashActor): Promise<unknown>;
  /** Deletes for good. Rows that something still needs stay in Trash. Returns file keys to remove from disk. */
  purge(tx: Tx, before: Date): Promise<{ count: number; files?: string[] }>;
};

const HANDLERS: Record<TrashEntity, TrashHandler> = {
  user: userTrash,
  role: roleTrash,
  article: articleTrash,
  category: categoryTrash,
  brand: brandTrash,
  colour: colourTrash,
  sizeChart: sizeChartTrash,
  material: attributeTrash("material"),
  sole: attributeTrash("sole"),
  occasion: attributeTrash("occasion"),
  season: attributeTrash("season"),
  sizeRun: sizeRunTrash,
  location: locationTrash,
  supplier: supplierTrash,
  purchase: purchaseTrash,
  supplierReturn: supplierReturnTrash,
  supplierPayment: supplierPaymentTrash,
};

/** Decides what a delete would do. It changes nothing. */
export async function planDelete(tx: Tx, actor: TrashActor, entity: TrashEntity, scope: Scope): Promise<Plan> {
  const rows = await ("ids" in scope
    ? HANDLERS[entity].candidates(tx, actor, "", scope.ids)
    : HANDLERS[entity].candidates(tx, actor, scope.q));
  const plan: Plan = { remove: [], skipped: [], linked: [], effects: {} };
  for (const { id, label, reason, effects = {}, linked = [] } of rows) {
    if (reason) plan.skipped.push({ id, label, reason });
    else {
      plan.remove.push({ id, label });
      plan.linked.push(...linked);
      for (const [key, amount] of Object.entries(effects) as [keyof Effects, number][])
        if (amount) plan.effects[key] = (plan.effects[key] ?? 0) + amount;
    }
  }
  return plan;
}

export async function moveToTrash(tx: Tx, actor: TrashActor, entity: TrashEntity, rows: Row[]) {
  const batch = await tx.deleteBatch.create({
    data: { entity, count: rows.length, actorId: actor.id, actorName: actor.name },
  });
  await HANDLERS[entity].mark(tx, { id: { in: rows.map((r) => r.id) } }, { deletedAt: new Date(), deleteBatchId: batch.id }, actor);
  return batch;
}

export type TrashBatch = {
  id: string;
  entity: TrashEntity;
  at: Date;
  actorId: string;
  actorName: string;
  rows: TrashedRow[];
};

/** What is in Trash, limited to what this user may restore. Newest first. */
export async function listTrash(tx: Tx, actor: TrashActor, only?: { batchId?: string; rowId?: string }) {
  const entities = TRASH_ENTITIES.filter((e) => can(actor, MANAGE[e]));
  const rows = new Map<string, TrashedRow[]>();
  for (const entity of entities)
    for (const row of await HANDLERS[entity].trashed(tx, actor)) {
      if ((only?.batchId && row.batchId !== only.batchId) || (only?.rowId && row.id !== only.rowId)) continue;
      rows.set(row.batchId, [...(rows.get(row.batchId) ?? []), row]);
    }
  const batches = await tx.deleteBatch.findMany({
    where: { id: { in: [...rows.keys()] } },
    orderBy: { createdAt: "desc" },
  });
  return batches.map(
    (b): TrashBatch => ({
      id: b.id,
      entity: b.entity as TrashEntity,
      at: b.createdAt,
      actorId: b.actorId,
      actorName: b.actorName,
      rows: rows.get(b.id)!.sort((x, y) => x.label.localeCompare(y.label)),
    }),
  );
}

export async function restoreRows(tx: Tx, actor: TrashActor, batch: TrashBatch) {
  const rows = batch.rows.filter((r) => !r.blocked);
  await HANDLERS[batch.entity].mark(
    tx,
    { id: { in: rows.map((r) => r.id) }, deleteBatchId: batch.id },
    { deletedAt: null, deleteBatchId: null },
    actor,
  );
  return rows;
}

/**
 * Permanent. Purchases go before their supplier, shoes before the lists they use, and staff before their roles.
 * Remove `files` from disk only after the transaction is saved.
 */
export async function purgeTrash(tx: Tx, before: Date) {
  const order: TrashEntity[] = [
    "purchase",
    "supplierReturn",
    "supplierPayment",
    "supplier",
    "article",
    "category",
    "brand",
    "colour",
    "sizeRun",
    "sizeChart",
    "location",
    "material",
    "sole",
    "occasion",
    "season",
    "user",
    "role",
  ];
  let count = 0;
  const files: string[] = [];
  for (const entity of order) {
    const gone = await HANDLERS[entity].purge(tx, before);
    count += gone.count;
    files.push(...(gone.files ?? []));
  }
  return { count, files };
}

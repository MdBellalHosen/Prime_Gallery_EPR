import type { Tx } from "@/lib/db";

type Category = { reorderLevel: number | null; parent: { reorderLevel: number | null } | null } | null;

/** Low-stock level of every size without its own number (PRD INV-04). */
export const categoryLevel = (category: Category) => category?.reorderLevel ?? category?.parent?.reorderLevel ?? 1;

export const isLow = (sellable: number, own: number | null, category: Category) => sellable <= (own ?? categoryLevel(category));

/** Shoes for sale with at least one low size. The same rule as `isLow`, in the database. */
export async function lowArticles(tx: Pick<Tx, "$queryRaw">) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT a.id
    FROM variants v
    JOIN article_colours ac ON ac.id = v.article_colour_id
    JOIN articles a ON a.id = ac.article_id
    LEFT JOIN categories c ON c.id = a.category_id
    LEFT JOIN categories p ON p.id = c.parent_id
    LEFT JOIN (
      SELECT variant_id, SUM(pairs) AS pairs FROM stock_balances WHERE status IN ('available', 'display') GROUP BY variant_id
    ) s ON s.variant_id = v.id
    WHERE a.deleted_at IS NULL AND a.active
      AND COALESCE(s.pairs, 0) <= COALESCE(v.reorder_level, c.reorder_level, p.reorder_level, 1)`;
  return rows.map((r) => r.id);
}

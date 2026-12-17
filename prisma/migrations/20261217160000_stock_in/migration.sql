-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('cash', 'bank', 'bkash', 'nagad', 'rocket', 'card');

-- CreateEnum
CREATE TYPE "supplier_entry_type" AS ENUM ('opening', 'purchase', 'payment', 'return');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.

ALTER TYPE "movement_type" ADD VALUE 'receive';
ALTER TYPE "movement_type" ADD VALUE 'supplierReturn';
ALTER TYPE "movement_type" ADD VALUE 'transfer';
ALTER TYPE "movement_type" ADD VALUE 'status';

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "reorder_level" INTEGER;

-- AlterTable
ALTER TABLE "variants" ALTER COLUMN "reorder_level" DROP NOT NULL,
ALTER COLUMN "reorder_level" DROP DEFAULT;

-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "delete_batch_id" TEXT,
ADD COLUMN     "deleted_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "note" TEXT,
ADD COLUMN     "ref_id" TEXT,
ADD COLUMN     "ref_label" TEXT;

-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "size_runs" (
    "id" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "chart_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "size_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "size_run_lines" (
    "run_id" TEXT NOT NULL,
    "size_id" TEXT NOT NULL,
    "pairs" INTEGER NOT NULL,

    CONSTRAINT "size_run_lines_pkey" PRIMARY KEY ("run_id","size_id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "reference" TEXT,
    "date" DATE NOT NULL,
    "discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "vat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "transport" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "transport_in_bill" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "bill_photo" TEXT,
    "pairs" INTEGER NOT NULL DEFAULT 0,
    "received_pairs" INTEGER NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "actor_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_lines" (
    "id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "variant_id" TEXT,
    "article_number" TEXT NOT NULL,
    "article_name" TEXT NOT NULL,
    "colour_name" TEXT NOT NULL,
    "size_label" TEXT NOT NULL,
    "sort" INTEGER NOT NULL,
    "pairs" INTEGER NOT NULL,
    "unit_cost" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "purchase_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipts" (
    "id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_name" TEXT NOT NULL,
    "undone_at" TIMESTAMP(3),
    "undone_by" TEXT,

    CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipt_lines" (
    "receipt_id" TEXT NOT NULL,
    "purchase_line_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "pairs" INTEGER NOT NULL,
    "landed_cost" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "goods_receipt_lines_pkey" PRIMARY KEY ("receipt_id","purchase_line_id")
);

-- CreateTable
CREATE TABLE "supplier_returns" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "from_status" "pair_status" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "actor_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "supplier_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_return_lines" (
    "return_id" TEXT NOT NULL,
    "purchase_line_id" TEXT NOT NULL,
    "pairs" INTEGER NOT NULL,
    "credit" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "supplier_return_lines_pkey" PRIMARY KEY ("return_id","purchase_line_id")
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "purchase_id" TEXT,
    "date" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "payment_method" NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "actor_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "delete_batch_id" TEXT,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_ledger" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supplier_id" TEXT NOT NULL,
    "type" "supplier_entry_type" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "ref_id" TEXT NOT NULL,
    "ref_label" TEXT,
    "correction" BOOLEAN NOT NULL DEFAULT false,
    "actor_id" TEXT,
    "actor_name" TEXT NOT NULL,

    CONSTRAINT "supplier_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_name_key" ON "suppliers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "size_runs_name_en_key" ON "size_runs"("name_en");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_number_key" ON "purchases"("number");

-- CreateIndex
CREATE INDEX "purchases_supplier_id_idx" ON "purchases"("supplier_id");

-- CreateIndex
CREATE INDEX "purchases_deleted_at_idx" ON "purchases"("deleted_at");

-- CreateIndex
CREATE INDEX "purchase_lines_variant_id_idx" ON "purchase_lines"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_lines_purchase_id_variant_id_key" ON "purchase_lines"("purchase_id", "variant_id");

-- CreateIndex
CREATE INDEX "goods_receipts_purchase_id_idx" ON "goods_receipts"("purchase_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_returns_number_key" ON "supplier_returns"("number");

-- CreateIndex
CREATE INDEX "supplier_returns_purchase_id_idx" ON "supplier_returns"("purchase_id");

-- CreateIndex
CREATE INDEX "supplier_payments_supplier_id_idx" ON "supplier_payments"("supplier_id");

-- CreateIndex
CREATE INDEX "supplier_payments_purchase_id_idx" ON "supplier_payments"("purchase_id");

-- CreateIndex
CREATE INDEX "supplier_ledger_supplier_id_id_idx" ON "supplier_ledger"("supplier_id", "id");

-- CreateIndex
CREATE INDEX "supplier_ledger_ref_id_idx" ON "supplier_ledger"("ref_id");

-- CreateIndex
CREATE INDEX "stock_movements_ref_id_idx" ON "stock_movements"("ref_id");

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "size_runs" ADD CONSTRAINT "size_runs_chart_id_fkey" FOREIGN KEY ("chart_id") REFERENCES "size_charts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "size_runs" ADD CONSTRAINT "size_runs_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "size_run_lines" ADD CONSTRAINT "size_run_lines_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "size_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "size_run_lines" ADD CONSTRAINT "size_run_lines_size_id_fkey" FOREIGN KEY ("size_id") REFERENCES "sizes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_purchase_line_id_fkey" FOREIGN KEY ("purchase_line_id") REFERENCES "purchase_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_returns" ADD CONSTRAINT "supplier_returns_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_returns" ADD CONSTRAINT "supplier_returns_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_returns" ADD CONSTRAINT "supplier_returns_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_return_lines" ADD CONSTRAINT "supplier_return_lines_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "supplier_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_return_lines" ADD CONSTRAINT "supplier_return_lines_purchase_line_id_fkey" FOREIGN KEY ("purchase_line_id") REFERENCES "purchase_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_delete_batch_id_fkey" FOREIGN KEY ("delete_batch_id") REFERENCES "delete_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_ledger" ADD CONSTRAINT "supplier_ledger_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- 1 was only the old default, so it now follows the category.
UPDATE "variants" SET "reorder_level" = NULL WHERE "reorder_level" = 1;

-- PO-1001 and SR-1001. A number is never used twice, also after a delete.
CREATE SEQUENCE "purchase_number_seq" START 1001;
CREATE SEQUENCE "supplier_return_number_seq" START 1001;

-- The supplier ledger is append-only. Its lines only go when their supplier is deleted for good.
CREATE FUNCTION "supplier_ledger_append_only"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM "suppliers" WHERE "id" = OLD."supplier_id") THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'supplier_ledger is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "supplier_ledger_no_change"
  BEFORE UPDATE OR DELETE ON "supplier_ledger"
  FOR EACH ROW EXECUTE FUNCTION "supplier_ledger_append_only"();
